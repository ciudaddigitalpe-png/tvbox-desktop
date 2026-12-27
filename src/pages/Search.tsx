import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { VodCard } from '@/components/VodCard'
import { Icon } from '@/components/icons'
import { mergeResults, useApp } from '@/store/useApp'
import { normalizeName } from '@/utils/normalize'
import type { CategoryBucket } from '@shared/types'

export function Search(): JSX.Element {
  const [params, setParams] = useSearchParams()
  const sites = useApp((s) => s.sites)
  const search = useApp((s) => s.search)
  const runSearch = useApp((s) => s.runSearch)
  const clearSearch = useApp((s) => s.clearSearch)
  const categories = useApp((s) => s.categories)
  const categoriesLoading = useApp((s) => s.categoriesLoading)
  const loadCategories = useApp((s) => s.loadCategories)
  const browse = useApp((s) => s.browse)
  const browseCategory = useApp((s) => s.browseCategory)
  const browseMore = useApp((s) => s.browseMore)
  const clearBrowse = useApp((s) => s.clearBrowse)
  const filterCommentary = useApp((s) => s.settings?.filterCommentary ?? true)
  const updateSettings = useApp((s) => s.updateSettings)

  const wdParam = params.get('wd') ?? ''
  const [siteFilter, setSiteFilter] = useState<string | null>(null)
  const lastRun = useRef('')

  const usable = useMemo(
    () => sites.filter((s) => s.enabled && s.searchable && !s.unsupported),
    [sites]
  )

  useEffect(() => {
    if (!wdParam || !usable.length) return
    if (lastRun.current === wdParam) return
    lastRun.current = wdParam
    setSiteFilter(null)
    void runSearch(wdParam)
  }, [wdParam, usable.length, runSearch])

  useEffect(() => {
    if (wdParam) return
    if (categories.length || categoriesLoading) return
    void loadCategories()
  }, [wdParam, categories.length, categoriesLoading, loadCategories])

  const hadWd = useRef('')
  useEffect(() => {
    const previous = hadWd.current
    hadWd.current = wdParam
    if (wdParam || !previous) return
    lastRun.current = ''
    clearSearch()
    setSiteFilter(null)
  }, [wdParam, clearSearch])

  const isBrowsing = !wdParam
  const source = isBrowsing ? browse.results : search.results

  const orderRef = useRef<{ key: string; map: Map<string, number>; seq: number }>({
    key: '',
    map: new Map(),
    seq: 0
  })
  const orderKey = `${browse.bucket}::${browse.sub}`
  const previousOrder =
    isBrowsing && browse.page > 1 && orderRef.current.key === orderKey
      ? orderRef.current.map
      : undefined

  const { merged, hidden } = useMemo(
    () =>
      mergeResults(source, {
        keyword: isBrowsing ? '' : search.wd,
        filterCommentary,
        previousOrder
      }),
    [source, isBrowsing, search.wd, filterCommentary, previousOrder]
  )

  useEffect(() => {
    const order = orderRef.current
    if (order.key !== orderKey || browse.page <= 1) {
      order.key = orderKey
      order.map = new Map()
      order.seq = 0
    }
    for (const v of merged) {
      const k = normalizeName(v.vod_name)
      if (!order.map.has(k)) order.map.set(k, order.seq++)
    }
  }, [merged, orderKey, browse.page])

  const visible = siteFilter ? merged.filter((v) => v.allSiteKeys.includes(siteFilter)) : merged

  const okSites = source.filter((r) => r.ok)
  const failedSites = source.filter((r) => !r.ok)
  const hitCount = okSites.reduce((sum, r) => sum + r.list.length, 0)

  function clearResults(): void {
    lastRun.current = ''
    clearSearch()
    clearBrowse()
    setParams({}, { replace: true })
  }

  const busy = isBrowsing ? browse.running : search.running
  const progressTotal = search.total || usable.length

  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const [atBottom, setAtBottom] = useState(false)
  const sentinelVisible = isBrowsing && Boolean(browse.bucket) && !browse.running
  const canLoadMore =
    sentinelVisible && !browse.error && browse.page < browse.pageCount && !busy

  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => setAtBottom(entries.some((e) => e.isIntersecting)),
      { rootMargin: '500px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [sentinelVisible, browse.bucket, browse.sub])

  useEffect(() => {
    if (!atBottom || !canLoadMore || browse.loadingMore) return
    void browseMore()
  }, [atBottom, canLoadMore, browse.loadingMore, browse.page, browseMore])

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-title">{isBrowsing ? 'Explorar categorías' : 'Búsqueda agregada'}</div>
          <div className="page-sub">
            {isBrowsing ? (
              <BrowseSub />
            ) : (
              `«${search.wd}» · ${okSites.length}/${progressTotal} fuentes respondieron · ${hitCount} resultados · ${merged.length} títulos únicos${
                hidden ? ` · ${hidden} resúmenes filtrados` : ''
              }`
            )}
          </div>
        </div>
        <div className="page-actions">
          {search.running ? (
            <span className="text-3 fs-13 hstack" style={{ gap: 8 }}>
              <span className="spin" />
              Buscando {search.done}/{progressTotal}
            </span>
          ) : null}
          {!isBrowsing || browse.bucket ? (
            <button type="button" className="btn btn-sm" onClick={clearResults}>
              Limpiar resultados
            </button>
          ) : null}
          <button
            type="button"
            className={`chip ${filterCommentary ? 'active' : ''}`}
            title="Ocultar videos cortos de resúmenes o comentarios con el mismo título"
            onClick={() => void updateSettings({ filterCommentary: !filterCommentary })}
          >
            <Icon name="filter" size={13} /> Filtrar resúmenes
            {hidden ? <span className="chip-count">{hidden}</span> : null}
          </button>
        </div>
      </div>

      {!usable.length ? (
        <EmptyState
          icon={<Icon name="screen-off" size={26} />}
          title="No hay fuentes disponibles"
          desc="Activa primero algunas fuentes AppleCMS o de reglas web en «Fuentes». Los sitios que requieren Spider se omiten automáticamente."
          actions={
            <Link className="btn btn-primary" to="/sites">
              Ir a Fuentes
            </Link>
          }
        />
      ) : null}

      {usable.length && isBrowsing ? (
        <CategoryBar
          categories={categories}
          loading={categoriesLoading}
          active={browse.bucket}
          onPick={(name) => {
            const bucket = categories.find((c) => c.name === name)
            void browseCategory(name, bucket && bucket.subs.length > 1 ? bucket.subs[0].name : '')
          }}
        />
      ) : null}

      {usable.length && isBrowsing && browse.bucket ? <SubBar /> : null}

      {usable.length && !isBrowsing ? (
        <div className="chips" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className={`chip ${siteFilter === null ? 'active' : ''}`}
            onClick={() => setSiteFilter(null)}
          >
            Todas las fuentes
            <span className="chip-count">{merged.length}</span>
          </button>
          {source.map((r) => (
            <button
              key={r.siteKey}
              type="button"
              className={`chip ${siteFilter === r.siteKey ? 'active' : ''}`}
              onClick={() => setSiteFilter(siteFilter === r.siteKey ? null : r.siteKey)}
              title={r.ok ? `${r.ms} ms` : r.message}
            >
              <span className={`dot ${r.ok && r.list.length ? 'ok' : r.ok ? '' : 'bad'}`} />
              {r.siteName}
              <span className="chip-count">{r.list.length}</span>
            </button>
          ))}
        </div>
      ) : null}

      {usable.length && (busy || source.length) ? (
        visible.length ? (
          <div className="poster-grid">
            {visible.map((vod) => (
              <VodCard key={`${vod.siteKey}-${vod.vod_id}`} vod={vod} />
            ))}
          </div>
        ) : (
          <EmptyState
            title={busy ? 'Cargando…' : 'Sin resultados todavía'}
            desc={
              busy
                ? 'Aún hay fuentes respondiendo; los resultados irán apareciendo.'
                : isBrowsing
                  ? 'Prueba otra categoría o comprueba el estado de las fuentes.'
                  : 'Prueba otra palabra clave o revisa las fuentes activas.'
            }
          />
        )
      ) : null}

      {isBrowsing && browse.bucket && !browse.running ? (
        <div className="load-more" ref={sentinelRef}>
          {browse.error ? (
            <>
              <span className="text-3 fs-13">Error al cargar la siguiente página: {browse.error}</span>
              <button type="button" className="btn" onClick={() => void browseMore()}>
                <Icon name="refresh" size={13} />
                Reintentar
              </button>
            </>
          ) : browse.loadingMore ? (
            <span className="text-3 fs-13 hstack" style={{ gap: 8 }}>
              <span className="spin" />
              Cargando página {browse.page + 1} / {browse.pageCount}…
            </span>
          ) : browse.page < browse.pageCount ? (
            <span className="text-3 fs-13">Desplaza hacia abajo para cargar más · Página {browse.page} / {browse.pageCount}</span>
          ) : (
            <span className="text-3 fs-13">Fin de la lista · {browse.page} páginas</span>
          )}
        </div>
      ) : null}

      {!busy && source.length && failedSites.length ? (
        <details className="failed-sites">
          <summary>
            {failedSites.length} fuentes no devolvieron resultados
            <span className="text-3 fs-12"> (clic para ver el motivo)</span>
          </summary>
          <div className="list">
            {failedSites.map((r) => (
              <div className="list-row" key={r.siteKey}>
                <div className="list-row-main">
                  <div className="list-row-title">{r.siteName}</div>
                  <div className="list-row-sub">{r.message}</div>
                </div>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  )
}

function bucketSites(bucket: CategoryBucket | undefined): number {
  if (!bucket) return 0
  return new Set(bucket.subs.flatMap((s) => s.sites.map((x) => x.siteKey))).size
}

function BrowseSub(): JSX.Element {
  const categories = useApp((s) => s.categories)
  const browse = useApp((s) => s.browse)
  if (browse.bucket) {
    const bucket = categories.find((c) => c.name === browse.bucket)
    const picked = browse.sub
      ? (bucket?.subs.filter((s) => s.name === browse.sub) ?? [])
      : (bucket?.subs ?? [])
    const siteCount = new Set(picked.flatMap((s) => s.sites.map((x) => x.siteKey))).size
    return (
      <>
        «{browse.bucket}
        {browse.sub ? ` · ${browse.sub}` : ''}» · {siteCount} fuentes ·{' '}
        {browse.results.reduce((n, r) => n + r.list.length, 0)} títulos
      </>
    )
  }
  return <>Explora el catálogo agrupado por tipo. Elige una categoría para empezar.</>
}

function SubBar(): JSX.Element | null {
  const categories = useApp((s) => s.categories)
  const browse = useApp((s) => s.browse)
  const browseCategory = useApp((s) => s.browseCategory)

  const bucket = categories.find((c) => c.name === browse.bucket)
  if (!bucket || bucket.subs.length < 2) return null

  return (
    <div className="chips sub-bar">
      <button
        type="button"
        className={`chip ${browse.sub ? '' : 'active'}`}
        onClick={() => void browseCategory(bucket.name, '')}
      >
        Todo
      </button>
      {bucket.subs.map((s) => (
        <button
          key={s.name}
          type="button"
          className={`chip ${browse.sub === s.name ? 'active' : ''}`}
          title={`Disponible en ${s.sites.length} fuentes`}
          onClick={() => void browseCategory(bucket.name, browse.sub === s.name ? '' : s.name)}
        >
          {s.name}
          <span className="chip-count">{s.sites.length}</span>
        </button>
      ))}
    </div>
  )
}

function CategoryBar({
  categories,
  loading,
  active,
  onPick
}: {
  categories: CategoryBucket[]
  loading: boolean
  active: string
  onPick: (name: string) => void
}): JSX.Element {
  if (loading && !categories.length) {
    return (
      <div className="cat-bar">
        <span className="text-3 fs-13 hstack" style={{ gap: 8 }}>
          <span className="spin" /> Leyendo categorías de las fuentes…
        </span>
      </div>
    )
  }
  if (!categories.length) {
    return (
      <div className="cat-bar">
        <span className="text-3 fs-13">
          No se pudieron obtener las categorías. Solo las fuentes AppleCMS admiten exploración por categoría.
        </span>
      </div>
    )
  }
  return (
    <div className="cat-grid">
      {categories.map((c) => (
        <button
          key={c.name}
          type="button"
          className={`cat-card ${active === c.name ? 'active' : ''}`}
          onClick={() => onPick(c.name)}
        >
          <span className="cat-name">{c.name}</span>
          <span className="cat-meta">
            {bucketSites(c)} fuentes · {c.subs.length} subcategorías
          </span>
        </button>
      ))}
    </div>
  )
}
