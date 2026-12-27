import { useCallback, useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import type { AppSettings, ConfigSource, ParseInfo, ParseTestResult } from '@shared/types'
import { useApp } from '@/store/useApp'
import { Switch } from '@/components/Switch'
import { Icon } from '@/components/icons'
import { relativeTime } from '@/utils/format'

export function Settings(): JSX.Element {
  const sources = useApp((s) => s.sources)
  const settings = useApp((s) => s.settings)
  const info = useApp((s) => s.info)
  const syncing = useApp((s) => s.syncing)
  const syncSource = useApp((s) => s.syncSource)
  const refreshAll = useApp((s) => s.refreshAll)
  const updateSettings = useApp((s) => s.updateSettings)
  const notify = useApp((s) => s.notify)
  const presets = useApp((s) => s.presets)
  const addPreset = useApp((s) => s.addPreset)

  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [adding, setAdding] = useState(false)
  const [addingPreset, setAddingPreset] = useState('')
  const [editing, setEditing] = useState<{ id: string; name: string; url: string } | null>(null)

  async function add(): Promise<void> {
    const value = url.trim()
    if (!value) {
      notify('Introduce una URL de suscripción o selecciona un archivo JSON', 'warn')
      return
    }
    setAdding(true)
    try {
      const created = await window.api.sources.add({
        name: name.trim() || undefined,
        url: value,
        kind: /^https?:\/\//i.test(value) ? 'url' : 'file'
      })
      setName('')
      setUrl('')
      await refreshAll()
      notify(`Añadida «${created.name}», sincronizando…`, 'success')
      await syncSource(created.id)
    } catch (err) {
      notify((err as Error).message, 'danger')
    } finally {
      setAdding(false)
    }
  }

  async function pick(): Promise<void> {
    const picked = await window.api.sources.pickFile()
    if (!picked) return
    setUrl(picked)
    if (!name.trim()) setName(guessName(picked))
  }

  async function remove(source: ConfigSource): Promise<void> {
    if (!window.confirm(`¿Eliminar la suscripción «${source.name}»?`)) return
    await window.api.sources.remove(source.id)
    await refreshAll()
    notify(`Eliminada «${source.name}»`, 'success')
  }

  async function saveEdit(): Promise<void> {
    if (!editing) return
    try {
      await window.api.sources.update(editing.id, { name: editing.name, url: editing.url })
      setEditing(null)
      await refreshAll()
      notify('Cambios guardados', 'success')
    } catch (err) {
      notify((err as Error).message, 'danger')
    }
  }

  async function toggle(source: ConfigSource, enabled: boolean): Promise<void> {
    await window.api.sources.update(source.id, { enabled })
    await refreshAll()
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-title">Ajustes</div>
          <div className="page-sub">Suscripciones, reproducción y preferencias de interfaz</div>
        </div>
      </div>

      <div className="settings-grid">
        <section className="section">
          <div className="section-head">
            <div className="section-title">Suscripciones de configuración</div>
            <div className="section-more">
              Compatible con JSON estándar de TVBox y formato tvbox-desktop/1
            </div>
          </div>

          <div className="panel">
            <div className="form-row">
              <div className="field" style={{ flex: '0 0 180px' }}>
                <label>Nombre (opcional)</label>
                <input
                  className="input"
                  value={name}
                  placeholder="Usa el name del JSON"
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="field grow">
                <label>URL de suscripción / archivo JSON</label>
                <input
                  className="input"
                  value={url}
                  placeholder="https://example.com/tvbox.json"
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void add()
                  }}
                />
              </div>
              <button type="button" className="btn" onClick={() => void pick()}>
                Subir archivo…
              </button>
              <button type="button" className="btn btn-primary" disabled={adding} onClick={() => void add()}>
                {adding ? <span className="spin" /> : '+'} Añadir
              </button>
            </div>
          </div>

          {presets.length ? (
            <div className="panel" style={{ marginTop: 12 }}>
              <div className="panel-body-pad">
                <div className="field-hint" style={{ marginBottom: 8 }}>
                  Suscripciones recomendadas integradas
                </div>
                {presets.map((preset) => (
                  <div className="preset-row" key={preset.id}>
                    <div className="grow">
                      <div className="list-row-title">{preset.name}</div>
                      <div className="list-row-sub">{preset.desc}</div>
                    </div>
                    <span className="tag tag-outline">
                      {preset.siteCount} sitios
                      {preset.liveCount ? ` · ${preset.liveCount} TV en vivo` : ''}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={addingPreset === preset.id}
                      onClick={async () => {
                        setAddingPreset(preset.id)
                        await addPreset(preset.id)
                        setAddingPreset('')
                      }}
                    >
                      {addingPreset === preset.id ? <span className="spin" /> : <Icon name="plus" size={13} />}
                      Añadir
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="panel" style={{ marginTop: 12 }}>
            <div className="list">
              {sources.map((source) => (
                <div className="list-row" key={source.id}>
                  <Switch
                    checked={source.enabled}
                    onChange={(v) => void toggle(source, v)}
                    title="Activar / desactivar suscripción"
                  />
                  {editing?.id === source.id ? (
                    <>
                      <div className="field grow">
                        <input
                          className="input"
                          value={editing.name}
                          placeholder="Nombre"
                          onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                        />
                      </div>
                      <div className="field grow" style={{ flex: 2 }}>
                        <input
                          className="input"
                          value={editing.url}
                          onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                        />
                      </div>
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => void saveEdit()}>
                        Guardar
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="list-row-main">
                        <div className="list-row-title">
                          <span className="truncate">{source.name}</span>
                          <span className="tag tag-outline">{source.kind === 'url' ? 'URL' : 'Local'}</span>
                          {source.error ? <span className="tag tag-danger">Error</span> : null}
                        </div>
                        <div className="list-row-sub truncate" title={source.url}>
                          {source.url}
                        </div>
                      </div>
                      <span className="fs-12 text-3 nowrap">
                        {source.siteCount} sitios · {source.liveCount} vivo · {source.parseCount} parsers
                      </span>
                      <span className="fs-12 text-3 nowrap">{relativeTime(source.lastSync)}</span>
                      <div className="list-row-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={Boolean(syncing[source.id])}
                          onClick={() => void syncSource(source.id)}
                        >
                          {syncing[source.id] ? <span className="spin" /> : <Icon name="refresh" size={13} />} Sincronizar
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setEditing({ id: source.id, name: source.name, url: source.url })}
                        >
                          Editar
                        </button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => void remove(source)}>
                          Eliminar
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}

              {!sources.length ? (
                <div className="empty" style={{ padding: 24 }}>
                  <div className="empty-desc">Todavía no hay suscripciones. Añade una con el formulario superior.</div>
                </div>
              ) : null}
            </div>
          </div>

          {sources.some((s) => s.error) ? (
            <div className="banner banner-warn" style={{ marginTop: 12 }}>
              <b>Errores de sincronización: </b>
              {sources
                .filter((s) => s.error)
                .map((s) => `${s.name}: ${s.error}`)
                .join('  |  ')}
            </div>
          ) : null}
        </section>

        <ParseSettingsSection />
        {settings ? <GeneralSettings settings={settings} onPatch={updateSettings} /> : null}

        <section className="section">
          <div className="section-head">
            <div className="section-title">Formato de configuración</div>
            <div className="section-more">Ejemplo mínimo compatible</div>
          </div>
          <div className="panel">
            <div className="code-block">{JSON_SAMPLE}</div>
            <div className="fs-12 text-3" style={{ marginTop: 10, lineHeight: 1.8 }}>
              <div>
                · <b>Formato A</b>: estructura estándar <span className="mono">sites / lives / parses</span> de TVBox.
              </div>
              <div>
                · <b>Formato B</b>: añade <span className="mono">"format": "tvbox-desktop/1"</span> para escribir solo{' '}
                <span className="mono">"type": "cms"</span> o <span className="mono">"html"</span>.
              </div>
              <div>
                · Las fuentes <span className="mono">type=0</span> (spiders Java jar/dex) no se ejecutan en web y se omiten automáticamente.
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <div className="section-title">Acerca de</div>
            <div className="section-more">
              <NavLink to="/sites">Ver fuentes →</NavLink>
            </div>
          </div>
          <div className="panel">
            <div className="kv">
              <div className="kv-key">Versión</div>
              <div className="kv-value mono">v{info?.version ?? '—'}</div>
            </div>
            <div className="kv">
              <div className="kv-key">Entorno</div>
              <div className="kv-value mono">
                Web · Node {info?.node ?? '—'}
              </div>
            </div>
            <div className="kv">
              <div className="kv-key">Datos locales</div>
              <div className="kv-value mono truncate" title={info?.userData}>
                {info?.userData ?? '—'}
              </div>
            </div>
            <div className="kv">
              <div className="kv-key">Componentes</div>
              <div className="kv-value">
                React · Express · ArtPlayer · hls.js · cheerio · Zustand
              </div>
            </div>
          </div>
          <div className="banner banner-info" style={{ marginTop: 12 }}>
            Esta aplicación es únicamente un reproductor y agregador: no aloja ni distribuye contenido multimedia propio.
          </div>
        </section>
      </div>
    </div>
  )
}

const JSON_SAMPLE = `{
  "format": "tvbox-desktop/1",
  "name": "Mi configuración",
  "sites": [
    { "key": "demo", "name": "Sitio CMS", "type": "cms",
      "api": "https://demo.example.com/api.php/provide/vod" },
    { "key": "html", "name": "Sitio Web", "type": "html",
      "api": "https://demo.example.com/search?wd={wd}",
      "rules": { "list": ".result li", "name": "a", "link": "a" } }
  ],
  "lives": [ { "name": "TV en vivo", "type": 0, "url": "https://example.com/live.txt" } ],
  "parses": [ { "name": "Parser", "type": 1, "url": "https://example.com/jx?url=" } ]
}`

interface GeneralProps {
  settings: AppSettings
  onPatch: (patch: Partial<AppSettings>) => Promise<void>
}

function statText(stat: ParseInfo['stat']): string {
  const total = stat.ok + stat.fail
  if (!total) return 'Sin probar'
  const parts = [`OK ${stat.ok}`, `Error ${stat.fail}`]
  if (stat.lastOk) parts.push(`Último ${stat.lastMs} ms`)
  return parts.join(' · ')
}

function ParseSettingsSection(): JSX.Element {
  const notify = useApp((s) => s.notify)
  const sources = useApp((s) => s.sources)
  const [list, setList] = useState<ParseInfo[]>([])
  const [busy, setBusy] = useState('')
  const [results, setResults] = useState<Record<string, ParseTestResult>>({})
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [flags, setFlags] = useState('')
  const [adding, setAdding] = useState(false)

  const reload = useCallback(async (): Promise<void> => {
    setList(await window.api.parse.list())
  }, [])

  useEffect(() => {
    void reload()
  }, [reload, sources])

  const test = async (item: ParseInfo): Promise<void> => {
    setBusy(item.url)
    try {
      const r = await window.api.parse.test(item.url)
      setResults((prev) => ({ ...prev, [item.url]: r }))
      await reload()
    } catch (err) {
      notify((err as Error).message, 'danger')
    } finally {
      setBusy('')
    }
  }

  const testAll = async (): Promise<void> => {
    for (const item of list) await test(item)
    notify('Pruebas completadas; clasificación actualizada', 'success')
  }

  const add = async (): Promise<void> => {
    if (!url.trim()) return
    setAdding(true)
    try {
      setList(await window.api.parse.add({ name, url, flags: flags.split(/[\s,|]+/).filter(Boolean) }))
      setName('')
      setUrl('')
      setFlags('')
      notify('Parser añadido', 'success')
    } catch (err) {
      notify((err as Error).message, 'danger')
    } finally {
      setAdding(false)
    }
  }

  const remove = async (item: ParseInfo): Promise<void> => {
    if (!window.confirm(`¿Eliminar el parser «${item.name}»?`)) return
    setList(await window.api.parse.remove(item.url))
    notify('Eliminado', 'success')
  }

  const custom = list.filter((p) => p.origin === 'custom').length

  return (
    <section className="section">
      <div className="section-head">
        <div className="section-title">Interfaces de análisis (parsers)</div>
        <div className="section-more">
          {list.length ? `${list.length} (${list.length - custom} de suscripción · ${custom} manuales)` : 'Ninguna'}
        </div>
      </div>
      <div className="panel panel-body-pad">
        <div className="fs-12 text-3" style={{ lineHeight: 1.8, marginBottom: 12 }}>
          Algunas líneas devuelven una página web en vez de un enlace directo. La app{' '}
          <b>primero intenta leer esa página directamente</b>; solo si no encuentra el flujo recurre
          a los parsers listados abajo según su tasa de éxito.
        </div>

        {list.length ? (
          <div className="list">
            {list.map((item) => {
              const r = results[item.url]
              return (
                <div className="list-row" key={item.url}>
                  <div className="list-row-main">
                    <div className="list-row-title">
                      {item.name}
                      <span className={`tag ${item.origin === 'custom' ? 'tag-accent' : 'tag-outline'}`}>
                        {item.origin === 'custom' ? 'Manual' : 'Suscripción'}
                      </span>
                      {item.type === 0 ? <span className="tag tag-warn">type=0 web</span> : null}
                    </div>
                    <div className="list-row-sub mono truncate">{item.url}</div>
                    <div className="list-row-sub">
                      {item.flags.length ? `Solo líneas: ${item.flags.join(' / ')}` : 'Todas las líneas'}
                      {' · '}
                      {statText(item.stat)}
                    </div>
                    {r ? (
                      <div className={`list-row-sub ${r.ok ? '' : 'text-3'}`}>
                        {r.ok ? (
                          <span className="mono truncate">✓ {r.ms} ms → {r.url}</span>
                        ) : (
                          <span>✗ {r.error}</span>
                        )}
                      </div>
                    ) : null}
                  </div>
                  <div className="list-row-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy === item.url}
                      onClick={() => void test(item)}
                    >
                      {busy === item.url ? <span className="spin" /> : <Icon name="check" size={13} />}
                      Probar
                    </button>
                    {item.origin === 'custom' ? (
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => void remove(item)}>
                        <Icon name="trash" size={13} />
                      </button>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="fs-13 text-3">
            No hay parsers configurados. Si tu suscripción incluye <span className="mono">parses</span>,
            aparecerán aquí automáticamente al sincronizar.
          </div>
        )}

        <div className="divider" />

        <div className="form-row">
          <div className="field" style={{ flex: '0 0 150px' }}>
            <label>Nombre</label>
            <input
              className="input"
              placeholder="Ej. Parser 1"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field" style={{ flex: '1 1 260px' }}>
            <label>URL del parser</label>
            <input
              className="input mono"
              placeholder="https://…/?url="
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </div>
          <div className="field" style={{ flex: '0 0 150px' }}>
            <label>Líneas permitidas</label>
            <input
              className="input mono"
              placeholder="Vacío = todas"
              value={flags}
              onChange={(e) => setFlags(e.target.value)}
            />
          </div>
          <button type="button" className="btn btn-primary" disabled={adding || !url.trim()} onClick={() => void add()}>
            <Icon name="plus" size={14} />
            Añadir
          </button>
        </div>

        {list.length ? (
          <div className="hstack" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void testAll()}>
              <Icon name="check" size={13} />
              Probar todos
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                setResults({})
                setList(await window.api.parse.resetStats())
                notify('Estadísticas reiniciadas', 'success')
              }}
            >
              Limpiar estadísticas
            </button>
          </div>
        ) : null}
      </div>
    </section>
  )
}

function GeneralSettings({ settings, onPatch }: GeneralProps): JSX.Element {
  const [draft, setDraft] = useState<AppSettings>(settings)
  useEffect(() => setDraft(settings), [settings])

  const dirty = JSON.stringify(draft) !== JSON.stringify(settings)

  return (
    <section className="section">
      <div className="section-head">
        <div className="section-title">General</div>
        <div className="section-more">{dirty ? 'Hay cambios sin guardar' : 'Guardado'}</div>
      </div>
      <div className="panel">
        <div className="form-row">
          <div className="field">
            <label>Concurrencia de búsqueda</label>
            <input
              className="input"
              type="number"
              min={1}
              max={32}
              value={draft.concurrency}
              onChange={(e) => setDraft({ ...draft, concurrency: clampInt(e.target.value, 1, 32, 8) })}
            />
            <div className="field-hint">Número de fuentes consultadas simultáneamente (1–32)</div>
          </div>
          <div className="field">
            <label>Tiempo de espera (s)</label>
            <input
              className="input"
              type="number"
              min={3}
              max={120}
              value={draft.timeout}
              onChange={(e) => setDraft({ ...draft, timeout: clampInt(e.target.value, 3, 120, 20) })}
            />
            <div className="field-hint">Máxima espera por solicitud a cada fuente</div>
          </div>
          <div className="field">
            <label>Densidad de interfaz</label>
            <select
              className="input"
              value={draft.density}
              onChange={(e) => setDraft({ ...draft, density: e.target.value as AppSettings['density'] })}
            >
              <option value="compact">Compacta (recomendada)</option>
              <option value="comfortable">Amplia</option>
            </select>
          </div>
          <div className="field" style={{ flex: '0 0 140px' }}>
            <label>Color de acento</label>
            <div className="hstack">
              <input
                className="input"
                type="color"
                style={{ width: 48, padding: 2 }}
                value={draft.accent}
                onChange={(e) => setDraft({ ...draft, accent: e.target.value })}
              />
              <span className="mono fs-12">{draft.accent}</span>
            </div>
          </div>
          <div className="field" style={{ flex: '1 1 260px' }}>
            <label>Filtrar resúmenes en búsqueda</label>
            <div className="hstack" style={{ paddingTop: 6, gap: 10 }}>
              <Switch
                checked={draft.filterCommentary}
                onChange={(next) => setDraft({ ...draft, filterCommentary: next })}
              />
              <span className="fs-13 text-2">
                {draft.filterCommentary ? 'Ocultar videos de resumen' : 'Mostrar todo'}
              </span>
            </div>
            <div className="field-hint">Oculta clips cortos tipo «resumen» que duplican el título original</div>
          </div>
        </div>

        <div className="field" style={{ marginTop: 8 }}>
          <label>User-Agent</label>
          <input
            className="input"
            value={draft.userAgent}
            onChange={(e) => setDraft({ ...draft, userAgent: e.target.value })}
          />
          <div className="field-hint">Algunas fuentes validan el User-Agent en cada solicitud</div>
        </div>

        <div className="hstack" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!dirty}
            onClick={() => void onPatch(draft)}
          >
            Guardar ajustes
          </button>
          <button type="button" className="btn" disabled={!dirty} onClick={() => setDraft(settings)}>
            Descartar cambios
          </button>
        </div>
      </div>
    </section>
  )
}

function clampInt(value: string, min: number, max: number, fallback: number): number {
  const n = Number.parseInt(value, 10)
  if (Number.isNaN(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function guessName(filePath: string): string {
  const base = filePath.split(/[\\/]/).pop() ?? 'configuración'
  return base.replace(/\.(json|txt)$/i, '')
}
