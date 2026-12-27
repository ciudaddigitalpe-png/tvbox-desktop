import type { LiveChannelEntry, LiveHealth } from '@shared/types'
import { isHttpUrl, isRoomUrl, roomPlatform } from '@shared/liveUrl'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { Icon } from '@/components/icons'
import { useApp } from '@/store/useApp'
import { createArt } from '@/utils/artplayer'

type HealthMap = Record<string, LiveHealth>

interface ChannelHealth {
  ok: number
  dead: number
  unknown: number
}

function healthOf(urls: string[], table: HealthMap): ChannelHealth {
  let ok = 0
  let dead = 0
  let unknown = 0
  for (const u of urls) {
    if (!isHttpUrl(u)) {
      unknown++
      continue
    }
    const h = table[u]
    if (!h) unknown++
    else if (h.ok) ok++
    else dead++
  }
  return { ok, dead, unknown }
}

export function Live(): JSX.Element {
  const live = useApp((s) => s.live)
  const liveLoading = useApp((s) => s.liveLoading)
  const loadLive = useApp((s) => s.loadLive)
  const settings = useApp((s) => s.settings)
  const sources = useApp((s) => s.sources)
  const notify = useApp((s) => s.notify)

  const [group, setGroup] = useState<string>('')
  const [kw, setKw] = useState('')
  const [picked, setPicked] = useState<LiveChannelEntry | null>(null)
  const [lineIndex, setLineIndex] = useState(0)
  const [pickSeq, setPickSeq] = useState(0)

  const [health, setHealth] = useState<HealthMap>({})
  const [showDead, setShowDead] = useState(false)
  const [probing, setProbing] = useState(false)
  const [picking, setPicking] = useState(false)
  const warmedRef = useRef<Set<string>>(new Set())

  const stageWrapRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const artRef = useRef<ReturnType<typeof createArt> | null>(null)

  const liveSourceCount = sources.reduce((sum, s) => sum + s.liveCount, 0)

  useEffect(() => {
    void loadLive()
  }, [loadLive])

  const groups = live?.groups ?? []

  useEffect(() => {
    warmedRef.current = new Set()
    void window.api.live
      .health()
      .then(setHealth)
      .catch(() => undefined)
  }, [live])

  useEffect(() => {
    if (!groups.length) return
    if (group && groups.some((g) => g.name === group)) return
    setGroup(groups[0].name)
  }, [groups, group])

  const channels = useMemo(() => {
    const word = kw.trim().toLowerCase()
    const all = groups.flatMap((g) => g.channels)
    if (word) return all.filter((c) => c.name.toLowerCase().includes(word))
    if (!group) return all
    return groups.find((g) => g.name === group)?.channels ?? []
  }, [groups, group, kw])

  const urlHealth = useCallback(
    (target: string): LiveHealth | undefined => (isHttpUrl(target) ? health[target] : undefined),
    [health]
  )

  const probe = useCallback(
    async (urls: string[], options?: { force?: boolean }): Promise<HealthMap | null> => {
      if (!urls.length) return null
      try {
        const next = await window.api.live.probe(urls, options)
        setHealth(next)
        return next
      } catch (err) {
        notify(`Error al comprobar líneas: ${(err as Error).message}`, 'danger')
        return null
      }
    },
    [notify]
  )

  const warm = useCallback(
    async (list: LiveChannelEntry[]): Promise<void> => {
      const urls = [...new Set(list.flatMap((c) => c.urls.map((u) => u.url)))]
        .filter(isHttpUrl)
        .filter((u) => !warmedRef.current.has(u))
      if (!urls.length) return
      for (const u of urls) warmedRef.current.add(u)
      setProbing(true)
      try {
        for (let i = 0; i < urls.length; i += 30) {
          const next = await probe(urls.slice(i, i + 30))
          if (!next) break
        }
      } finally {
        setProbing(false)
      }
    },
    [probe]
  )

  useEffect(() => {
    if (!channels.length) return
    const timer = setTimeout(() => void warm(channels.slice(0, 60)), 400)
    return () => clearTimeout(timer)
  }, [channels, warm])

  const rawUrl = picked?.urls[lineIndex]?.url ?? ''

  const [resolved, setResolved] = useState<{ url: string; referer: string; line?: string } | null>(null)
  const [resolving, setResolving] = useState(false)
  const [resolveError, setResolveError] = useState('')
  const [retrySeq, setRetrySeq] = useState(0)

  useEffect(() => {
    if (!rawUrl) {
      setResolved(null)
      setResolveError('')
      setResolving(false)
      return
    }
    if (!isRoomUrl(rawUrl)) {
      setResolved({ url: rawUrl, referer: '' })
      setResolveError('')
      setResolving(false)
      return
    }
    let cancelled = false
    setResolving(true)
    setResolved(null)
    setResolveError('')
    void window.api.live
      .resolve(rawUrl)
      .then((r) => {
        if (!cancelled) setResolved(r)
      })
      .catch((err: Error) => {
        if (!cancelled) setResolveError(err.message)
      })
      .finally(() => {
        if (!cancelled) setResolving(false)
      })
    return () => {
      cancelled = true
    }
  }, [rawUrl, retrySeq])

  const url = resolved?.url ?? ''

  const latestRef = useRef({ picked, lineIndex })
  useEffect(() => {
    latestRef.current = { picked, lineIndex }
  }, [picked, lineIndex])

  useEffect(() => {
    const el = stageRef.current
    if (!el || !url) return
    el.innerHTML = ''
    const art = createArt(el, {
      url,
      referer: resolved?.referer || undefined,
      accent: settings?.accent,
      live: true
    })
    artRef.current = art
    art.on('video:error', () => {
      const { picked: cur, lineIndex: idx } = latestRef.current
      const total = cur?.urls.length ?? 0
      if (cur && idx + 1 < total) {
        setLineIndex(idx + 1)
        notify(`Esta línea no respondió; cambiando a la línea ${idx + 2} / ${total}`, 'warn')
        return
      }
      art.notice.show = 'Error al cargar el canal; prueba otra línea'
    })
    return () => {
      artRef.current = null
      art.destroy(false)
    }
  }, [url, resolved?.referer, settings?.accent, notify])

  const play = useCallback(
    async (channel: LiveChannelEntry): Promise<void> => {
      setPicked(channel)
      setPickSeq((n) => n + 1)

      const known = channel.urls.findIndex((u) => isHttpUrl(u.url) && health[u.url]?.ok)
      if (known >= 0) {
        setLineIndex(known)
        return
      }
      setLineIndex(0)

      const urls = channel.urls.map((u) => u.url).filter(isHttpUrl)
      if (!urls.length) return
      setPicking(true)
      try {
        const next = await probe(urls)
        const hit = next ? channel.urls.findIndex((u) => next[u.url]?.ok) : -1
        if (hit > 0) setLineIndex(hit)
        else if (next && hit < 0) {
          notify(`${channel.name}: ninguna de las ${urls.length} líneas respondió`, 'warn')
        }
      } finally {
        setPicking(false)
      }
    },
    [health, notify, probe]
  )

  useEffect(() => {
    if (!pickSeq) return
    stageWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [pickSeq])

  const openExternal = useCallback(async (): Promise<void> => {
    if (!picked || !url) return
    try {
      await window.api.player.open(url, picked.name)
    } catch (err) {
      notify((err as Error).message, 'danger')
    }
  }, [picked, url, notify])

  const copyUrl = useCallback(async (): Promise<void> => {
    if (!url) return
    await navigator.clipboard.writeText(url)
    notify('URL de reproducción copiada', 'success')
  }, [url, notify])

  const recheck = useCallback(async (): Promise<void> => {
    await window.api.live.clearHealth()
    warmedRef.current = new Set()
    setHealth({})
    const list = channels.slice(0, 60)
    notify(`Comprobando ${list.length} canales…`, 'info')
    await warm(list)
    notify('Comprobación completada', 'success')
  }, [channels, warm, notify])

  const { visible, hidden } = useMemo(() => {
    const alive: LiveChannelEntry[] = []
    const dead: LiveChannelEntry[] = []
    for (const c of channels) {
      const h = healthOf(
        c.urls.map((u) => u.url),
        health
      )
      if (h.ok === 0 && h.unknown === 0) dead.push(c)
      else alive.push(c)
    }
    return { visible: alive, hidden: dead }
  }, [channels, health])

  const shown = showDead ? channels : visible

  if (!liveSourceCount && !live?.total) {
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <div className="page-title">TV en vivo</div>
            <div className="page-sub">Canales obtenidos del campo lives de tus suscripciones</div>
          </div>
        </div>
        <EmptyState
          icon={<Icon name="live" size={26} />}
          title="No hay listas de TV en vivo"
          desc="El campo lives está vacío en tus configuraciones. Añade una suscripción con canales IPTV y sincronízala."
          actions={
            <NavLink to="/settings" className="btn btn-primary">
              Gestionar suscripciones
            </NavLink>
          }
        />
      </div>
    )
  }

  const failed = live?.sources.filter((s) => s.error) ?? []
  const channelCount = groups.reduce((n, g) => n + g.channels.length, 0)

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-title">TV en vivo</div>
          <div className="page-sub">
            {liveLoading
              ? 'Cargando lista de canales…'
              : `${groups.length} grupos · ${channelCount} canales · ${live?.sources.length ?? 0} fuentes`}
          </div>
        </div>
        <div className="page-actions">
          {probing ? (
            <span className="page-actions-note">
              <span className="spin" />
              Comprobando líneas…
            </span>
          ) : null}
          <button
            type="button"
            className="btn btn-ghost"
            disabled={probing || liveLoading}
            onClick={() => void recheck()}
          >
            <Icon name="check" size={14} />
            Comprobar líneas
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={liveLoading}
            onClick={() => void loadLive(true)}
          >
            {liveLoading ? <span className="spin" /> : <Icon name="refresh" size={14} />}
            Recargar
          </button>
        </div>
      </div>

      {failed.length ? (
        <div className="banner banner-warn">
          {failed.length} fuentes en vivo fallaron: {failed.map((s) => s.name).join(', ')}
          <br />
          <span className="text-3 fs-12">{failed[0].error}</span>
        </div>
      ) : null}

      {live && !live.total ? (
        <EmptyState
          icon={<Icon name="live" size={26} />}
          title="No se encontraron canales"
          desc="Puede que la fuente haya caducado o use un formato incompatible. Prueba a recargar."
        />
      ) : null}

      {live?.total ? (
        <div className="live-layout">
          <aside className="live-groups">
            <div className="live-search">
              <Icon name="search" size={14} />
              <input
                className="input"
                placeholder="Buscar canal"
                value={kw}
                onChange={(e) => setKw(e.target.value)}
              />
            </div>
            <div className="live-group-list">
              {groups.map((g) => (
                <button
                  type="button"
                  key={g.name}
                  className={`live-group${!kw && g.name === group ? ' active' : ''}`}
                  onClick={() => {
                    setKw('')
                    setGroup(g.name)
                  }}
                >
                  <span className="grow truncate">{g.name}</span>
                  <span className="live-group-count">{g.channels.length}</span>
                </button>
              ))}
            </div>
          </aside>

          <div className="live-main">
            {picked ? (
              <div className="live-stage-wrap" ref={stageWrapRef}>
                <div className="live-stage-head">
                  <span className="live-stage-name">{picked.name}</span>
                  <span className="tag tag-outline">{picked.group}</span>
                  {picked.urls.length > 1 ? (
                    <span className="source-chips">
                      {picked.urls.map((u, i) => {
                        const h = urlHealth(u.url)
                        return (
                          <button
                            type="button"
                            key={u.url}
                            className={`chip chip-source${i === lineIndex ? ' active' : ''}`}
                            title={h ? `${u.url} (${h.ok ? `OK ${h.ms} ms` : h.error})` : u.url}
                            onClick={() => setLineIndex(i)}
                          >
                            {i === lineIndex ? <Icon name="check" size={12} /> : null}
                            {h ? <span className={`dot ${h.ok ? 'ok' : 'bad'}`} /> : null}
                            {u.source}
                          </button>
                        )
                      })}
                    </span>
                  ) : null}
                  <span className="grow" />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={!url}
                    onClick={() => void openExternal()}
                  >
                    <Icon name="external" size={13} />
                    Externo
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={!url}
                    onClick={() => void copyUrl()}
                  >
                    <Icon name="link" size={13} />
                    Copiar URL
                  </button>
                </div>
                {resolveError ? (
                  <div className="live-stage live-stage-msg">
                    <Icon name="alert" size={22} />
                    <div className="live-stage-msg-title">No se pudo resolver el enlace</div>
                    <div className="live-stage-msg-desc">{resolveError}</div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setRetrySeq((n) => n + 1)}
                    >
                      <Icon name="refresh" size={13} />
                      Reintentar
                    </button>
                  </div>
                ) : resolving ? (
                  <div className="live-stage live-stage-msg">
                    <span className="spin" />
                    <div className="live-stage-msg-desc">
                      Obteniendo dirección en directo desde {roomPlatform(rawUrl) ?? 'la plataforma'}…
                    </div>
                  </div>
                ) : picking ? (
                  <div className="live-stage live-stage-msg">
                    <span className="spin" />
                    <div className="live-stage-msg-desc">Buscando una línea disponible…</div>
                  </div>
                ) : (
                  <div className="live-stage" ref={stageRef} />
                )}
                <div className="player-url mono" title={url || rawUrl}>
                  <span className="player-url-text">{url || rawUrl}</span>
                </div>
              </div>
            ) : null}

            <div className="live-channels-head">
              <span>
                {channels.length} canales
                {hidden.length ? ` · ${hidden.length} sin línea disponible` : ''}
              </span>
              <span className="grow" />
              {hidden.length || showDead ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowDead((v) => !v)}
                >
                  {showDead ? `Ocultar ${hidden.length} caídos` : `Mostrar ${hidden.length} caídos`}
                </button>
              ) : null}
            </div>

            <div className="live-channels">
              {shown.map((c) => {
                const h = healthOf(
                  c.urls.map((u) => u.url),
                  health
                )
                const dead = h.ok === 0 && h.unknown === 0
                return (
                  <button
                    type="button"
                    key={`${c.group}::${c.name}`}
                    className={`live-channel${picked?.name === c.name ? ' active' : ''}${dead ? ' is-dead' : ''}`}
                    title={h.ok ? `${h.ok} líneas disponibles` : undefined}
                    onClick={() => void play(c)}
                  >
                    <span className="live-channel-name truncate">{c.name}</span>
                    {dead ? (
                      <span className="live-channel-lines live-channel-dead">Caído</span>
                    ) : c.urls.length > 1 ? (
                      <span className="live-channel-lines">
                        {h.ok ? `${h.ok}/${c.urls.length}` : `${c.urls.length} líneas`}
                      </span>
                    ) : null}
                  </button>
                )
              })}
              {!shown.length ? (
                <div className="field-hint">
                  {kw
                    ? 'No hay canales que coincidan.'
                    : hidden.length
                      ? `Los ${hidden.length} canales de este grupo no respondieron. Pulsa «Mostrar caídos» arriba para verlos.`
                      : 'No hay canales en este grupo.'}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
