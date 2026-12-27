import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { FavoriteItem, HistoryGroup, HistoryItem } from '@shared/types'
import { EmptyState } from '@/components/EmptyState'
import { Poster } from '@/components/Poster'
import { Icon } from '@/components/icons'
import { libraryKey, useApp } from '@/store/useApp'
import { formatClock, relativeTime, watchPercent } from '@/utils/format'

type Tab = 'favorites' | 'history'

export function Library(): JSX.Element {
  const favorites = useApp((s) => s.favorites)
  const history = useApp((s) => s.history)
  const loadLibrary = useApp((s) => s.loadLibrary)
  const clearFavorites = useApp((s) => s.clearFavorites)
  const clearHistory = useApp((s) => s.clearHistory)
  const removeFavorite = useApp((s) => s.removeFavorite)
  const removeHistory = useApp((s) => s.removeHistory)
  const [tab, setTab] = useState<Tab>('favorites')
  const [pick, setPick] = useState<Record<string, string>>({})

  const shownOf = (group: HistoryGroup): HistoryItem => {
    const want = pick[group.key]
    if (want) {
      const hit = group.items.find((i) => libraryKey(i.siteKey, i.vodId) === want)
      if (hit) return hit
    }
    return group.items[0]
  }

  useEffect(() => {
    void loadLibrary()
  }, [loadLibrary])

  useEffect(() => {
    if (!favorites.length && history.length) setTab('history')
  }, [favorites.length, history.length])

  const body = useMemo(() => {
    if (tab === 'favorites') {
      if (!favorites.length) {
        return (
          <EmptyState
            icon={<Icon name="star" size={26} />}
            title="Aún no tienes favoritos"
            desc="Pulsa «Favorito» en la ficha de cualquier título para guardarlo aquí."
          />
        )
      }
      return (
        <div className="poster-grid">
          {favorites.map((item: FavoriteItem) => (
            <div className="vod-card" key={libraryKey(item.siteKey, item.vodId)}>
              <Link to={`/detail/${encodeURIComponent(item.siteKey)}/${encodeURIComponent(item.vodId)}`}>
                <Poster src={item.pic} name={item.name} />
              </Link>
              <div className="vod-card-body">
                <Link
                  className="vod-card-title truncate"
                  to={`/detail/${encodeURIComponent(item.siteKey)}/${encodeURIComponent(item.vodId)}`}
                  title={item.name}
                >
                  {item.name}
                </Link>
                <div className="vod-card-meta">
                  {item.remarks ? <span className="truncate">{item.remarks}</span> : null}
                  {item.score ? <span className="vod-card-score">{item.score}</span> : null}
                </div>
                <div className="vod-card-tags">
                  <span className="tag tag-outline truncate">{item.siteName}</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    title="Quitar de favoritos"
                    onClick={() => void removeFavorite(libraryKey(item.siteKey, item.vodId))}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )
    }

    if (!history.length) {
      return (
        <EmptyState
          icon={<Icon name="clock" size={26} />}
          title="Aún no hay historial"
          desc="Cuando empieces a reproducir, aquí se guardará el episodio y el minuto exacto."
        />
      )
    }
    return (
      <div className="library-history">
        {history.map((group) => {
          const item = shownOf(group)
          const pct = watchPercent(item)
          const altKey = libraryKey(item.siteKey, item.vodId)
          const playTo = `/play/${encodeURIComponent(item.siteKey)}/${encodeURIComponent(item.vodId)}/${item.lineIndex}/${item.epIndex}`
          return (
            <div className="history-row" key={group.key}>
              <Link className="history-poster" to={playTo}>
                <Poster src={item.pic ?? group.pic} name={group.name} />
              </Link>
              <div className="history-main">
                <div className="history-title">
                  <Link to={`/detail/${encodeURIComponent(item.siteKey)}/${encodeURIComponent(item.vodId)}`}>
                    {group.name}
                  </Link>
                </div>
                <div className="history-sub">
                  {item.epName ? <span>Visto: {item.epName}</span> : <span>Ep. {item.epIndex + 1}</span>}
                  <span className="text-3">·</span>
                  <span className="text-3">{item.siteName}</span>
                  <span className="text-3">·</span>
                  <span className="text-3">{relativeTime(item.updatedAt)}</span>
                </div>
                {pct !== null ? (
                  <div className="history-progress" title={`${pct}% visto`}>
                    <span className="history-progress-track">
                      <span className="history-progress-fill" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="history-progress-text">
                      {formatClock(item.position)} / {formatClock(item.duration)}
                    </span>
                  </div>
                ) : null}
                {group.items.length > 1 ? (
                  <div className="history-sources">
                    <span className="text-3 fs-12">{group.items.length} fuentes</span>
                    {group.items.map((alt) => {
                      const key = libraryKey(alt.siteKey, alt.vodId)
                      return (
                        <button
                          type="button"
                          key={key}
                          className={`chip${key === altKey ? ' active' : ''}`}
                          title={`${alt.siteName} · ${alt.epName || `Ep. ${alt.epIndex + 1}`} · ${relativeTime(alt.updatedAt)}`}
                          onClick={() => setPick((p) => ({ ...p, [group.key]: key }))}
                        >
                          {alt.siteName}
                        </button>
                      )
                    })}
                  </div>
                ) : null}
              </div>
              <div className="history-actions">
                <Link className="btn btn-sm btn-primary" to={playTo}>
                  <Icon name="play" size={13} />
                  Continuar
                </Link>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  title={group.items.length > 1 ? 'Eliminar registros de todas las fuentes' : 'Eliminar del historial'}
                  onClick={() => {
                    if (
                      group.items.length > 1 &&
                      !window.confirm(`¿Eliminar el historial de «${group.name}» en las ${group.items.length} fuentes?`)
                    ) {
                      return
                    }
                    void removeHistory(group.key)
                  }}
                >
                  <Icon name="trash" size={13} />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    )
  }, [tab, favorites, history, removeFavorite, removeHistory, pick, shownOf])

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-title">Favoritos e historial</div>
          <div className="page-sub">
            {favorites.length} favoritos · {history.length} en historial
          </div>
        </div>
        <div className="page-actions">
          <div className="chips">
            <button
              type="button"
              className={`chip${tab === 'favorites' ? ' active' : ''}`}
              onClick={() => setTab('favorites')}
            >
              Favoritos
              <span className="chip-count">{favorites.length}</span>
            </button>
            <button
              type="button"
              className={`chip${tab === 'history' ? ' active' : ''}`}
              onClick={() => setTab('history')}
            >
              Historial
              <span className="chip-count">{history.length}</span>
            </button>
          </div>
          {tab === 'favorites' && favorites.length ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (window.confirm('¿Vaciar todos los favoritos?')) void clearFavorites()
              }}
            >
              <Icon name="trash" size={13} />
              Vaciar favoritos
            </button>
          ) : null}
          {tab === 'history' && history.length ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (window.confirm('¿Vaciar todo el historial?')) void clearHistory()
              }}
            >
              <Icon name="trash" size={13} />
              Vaciar historial
            </button>
          ) : null}
        </div>
      </div>

      {body}
    </div>
  )
}
