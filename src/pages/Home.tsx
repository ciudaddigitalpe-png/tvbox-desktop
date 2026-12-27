import { useEffect, useMemo } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { SITE_TYPE_LABEL } from '@shared/siteLabels'
import { Poster } from '@/components/Poster'
import { VodCard } from '@/components/VodCard'
import { useApp } from '@/store/useApp'
import { relativeTime, watchPercent } from '@/utils/format'
import { Icon } from '@/components/icons'

export function Home(): JSX.Element {
  const sources = useApp((s) => s.sources)
  const sites = useApp((s) => s.sites)
  const history = useApp((s) => s.history)
  const home = useApp((s) => s.home)
  const homeLoading = useApp((s) => s.homeLoading)
  const homeLoaded = useApp((s) => s.homeLoaded)
  const loadHome = useApp((s) => s.loadHome)
  const syncAll = useApp((s) => s.syncAll)
  const syncing = useApp((s) => s.syncing)

  useEffect(() => {
    if (!homeLoaded && !homeLoading) void loadHome()
  }, [homeLoaded, homeLoading, loadHome])

  const stats = useMemo(() => {
    const usable = sites.filter((s) => s.enabled && !s.unsupported)
    const searchable = usable.filter((s) => s.searchable)
    const tested = sites.filter((s) => typeof s.health === 'number' && s.health >= 0)
    const avg = tested.length
      ? Math.round(tested.reduce((sum, s) => sum + (s.health ?? 0), 0) / tested.length)
      : 0
    return { usable: usable.length, searchable: searchable.length, avg, tested: tested.length }
  }, [sites])

  const lastSync = sources.reduce((max, s) => Math.max(max, s.lastSync), 0)
  const busy = Object.keys(syncing).length > 0

  return (
    <div className="page">
      <div className="hero">
        <h1 className="hero-title">TVBox Desktop</h1>
        <p className="hero-sub">
          Cliente minimalista en blanco para agregar fuentes de cine, series y TV en vivo ·
          Suscripciones JSON · Exploración por categorías · Reproducción HLS multi-línea · Favoritos e historial.
        </p>
        <div className="hero-actions">
          <NavLink to="/settings" className="btn btn-primary">
            Gestionar suscripciones
          </NavLink>
          <NavLink to="/sites" className="btn">
            Gestionar fuentes ({stats.usable})
          </NavLink>
          <button type="button" className="btn" disabled={busy} onClick={() => void syncAll()}>
            {busy ? <span className="spin" /> : <Icon name="refresh" size={15} />} Sincronizar todo
          </button>
          <button type="button" className="btn" disabled={homeLoading} onClick={() => void loadHome(true)}>
            {homeLoading ? <span className="spin" /> : <Icon name="refresh" size={15} />} Actualizar secciones
          </button>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">Suscripciones</div>
          <div className="stat-value">
            {sources.length}
            <small> / {sources.filter((s) => s.enabled).length} activas</small>
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Total de sitios</div>
          <div className="stat-value">
            {sites.length}
            <small>sitios</small>
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Sitios disponibles</div>
          <div className="stat-value">
            {stats.usable}
            <small>{stats.searchable} buscables</small>
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Latencia media</div>
          <div className="stat-value" style={{ color: stats.avg ? 'var(--success)' : undefined }}>
            {stats.avg || '—'}
            <small>{stats.avg ? 'ms' : `${stats.tested} probados`}</small>
          </div>
        </div>
      </div>

      {history.length ? (
        <div className="section">
          <div className="section-head">
            <div className="section-title">Continuar viendo</div>
            <div className="section-more">
              <NavLink to="/library">Todo el historial →</NavLink>
            </div>
          </div>
          <div className="continue-row">
            {history.slice(0, 6).map((group) => {
              const item = group.items[0]
              const pct = watchPercent(item)
              const to = `/play/${encodeURIComponent(item.siteKey)}/${encodeURIComponent(item.vodId)}/${item.lineIndex}/${item.epIndex}`
              return (
                <Link className="continue-card" key={group.key} to={to}>
                  <div className="continue-poster">
                    <Poster src={item.pic ?? group.pic} name={group.name} />
                    <span className="continue-play">
                      <Icon name="play" size={16} />
                    </span>
                  </div>
                  <div className="continue-body">
                    <div className="continue-title truncate" title={group.name}>
                      {group.name}
                    </div>
                    <div className="continue-sub truncate">
                      {item.epName || `Ep. ${item.epIndex + 1}`} · {relativeTime(item.updatedAt)}
                      {group.items.length > 1 ? ` · ${group.items.length} fuentes` : ''}
                    </div>
                    {pct !== null ? (
                      <div className="continue-bar" title={`${pct}% visto`}>
                        <span style={{ width: `${pct}%` }} />
                      </div>
                    ) : null}
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
      ) : null}

      {home.length
        ? home.map((section) => (
            <div className="section" key={section.key}>
              <div className="section-head">
                <div className="section-title">
                  {section.title}
                  {section.origin === 'default' ? (
                    <span className="tag tag-outline" style={{ marginLeft: 8 }}>
                      Auto
                    </span>
                  ) : null}
                </div>
                <div className="section-more">
                  {section.error ? (
                    <span className="text-3" title={section.error}>
                      {section.error}
                    </span>
                  ) : (
                    <>
                      <span className="text-3">{section.items.length} títulos</span>
                      <NavLink to="/search" style={{ marginLeft: 8 }}>
                        Explorar categorías →
                      </NavLink>
                    </>
                  )}
                </div>
              </div>
              {section.items.length ? (
                <div className="home-row">
                  {section.items.map((vod) => (
                    <VodCard key={`${vod.siteKey}-${vod.vod_id}`} vod={vod} />
                  ))}
                </div>
              ) : null}
            </div>
          ))
        : null}

      {homeLoading && !home.length ? (
        <div className="section">
          <div className="section-head">
            <div className="section-title">Cargando novedades de cada fuente…</div>
            <div className="section-more">
              <span className="text-3">La primera carga puede tardar unos segundos</span>
            </div>
          </div>
          <div className="home-row">
            {Array.from({ length: 6 }, (_, i) => (
              <div className="vod-card" key={i}>
                <span className="skeleton sk-poster" />
                <div className="vod-card-body">
                  <span className="skeleton sk-line" />
                  <span className="skeleton sk-line-short" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="section">
        <div className="section-head">
          <div className="section-title">Estado de suscripciones</div>
          <div className="section-more">
            Última sincronización: {relativeTime(lastSync)}
            <NavLink to="/settings" style={{ marginLeft: 8 }}>
              Gestionar →
            </NavLink>
          </div>
        </div>
        <div className="panel">
          <div className="list">
            {sources.map((source) => (
              <div className="list-row" key={source.id}>
                <span className={`dot ${source.error ? 'bad' : source.lastSync ? 'ok' : ''}`} />
                <div className="list-row-main">
                  <div className="list-row-title">{source.name}</div>
                  <div className="list-row-sub">
                    {source.kind === 'url' ? source.url : `Archivo local · ${source.url}`}
                  </div>
                </div>
                {source.error ? (
                  <span className="tag tag-danger" title={source.error}>
                    Error
                  </span>
                ) : null}
                <span className="tag tag-outline">{source.siteCount} sitios</span>
                <span className="tag tag-outline">{source.liveCount} vivo</span>
                <span className="tag tag-outline">{source.parseCount} parsers</span>
                <span className="fs-12 text-3 nowrap">{relativeTime(source.lastSync)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="section">
        <div className="section-head">
          <div className="section-title">Resumen de fuentes por tipo</div>
          <div className="section-more">
            <NavLink to="/sites">Ver todas las fuentes →</NavLink>
          </div>
        </div>
        <div className="stat-grid">
          {([3, 1, 4, 0, 2] as const).map((type) => {
            const group = sites.filter((s) => s.type === type)
            if (!group.length) return null
            return (
              <div className="stat" key={type}>
                <div className="stat-label">{SITE_TYPE_LABEL[type]}</div>
                <div className="stat-value">
                  {group.length}
                  <small>{group.filter((s) => s.enabled).length} activas</small>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
