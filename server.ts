import 'dotenv/config'
import express, { type Request, type Response } from 'express'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer as createViteServer } from 'vite'
import type {
  AiFrame,
  AiSummaryInput,
  AppInfo,
  FavoriteItem,
  HistoryItem,
  SearchOptions
} from './src/shared/types'
import { summarizeEpisode, summarizeEpisodeVisual } from './src/server/services/ai'
import { browseCategory, clearCategoryCache, listCategories } from './src/server/services/category'
import { getVodDetail } from './src/server/services/detail'
import { clearHomeCache, listHomeSections } from './src/server/services/home'
import { DEFAULT_UA } from './src/server/services/http'
import {
  clearFavorites,
  clearHistory,
  getLibrary,
  recordHistory,
  removeFavorite,
  removeHistoryGroup,
  toggleFavorite
} from './src/server/services/library'
import { clearLiveCache, loadLive } from './src/server/services/live'
import { clearHealth, getHealth, probeLines } from './src/server/services/liveHealth'
import {
  addParse,
  listParses,
  removeParse,
  resetParseStats,
  resolvePlayUrl,
  testParse
} from './src/server/services/parse'
import { detectPlayers, openInPlayer } from './src/server/services/player'
import { addPreset, ensureBundledSources, listPresets } from './src/server/services/presets'
import { cancelSearch, searchAll } from './src/server/services/search'
import { getSettings, saveSettings } from './src/server/services/settings'
import { getSites, setSiteEnabled, setSitesEnabled, testSite } from './src/server/services/sites'
import {
  addSource,
  hydrate,
  listSources,
  removeSource,
  syncAll,
  syncSource,
  updateSource
} from './src/server/services/sources'
import { flushStore, getDataDir } from './src/server/services/store'
import { headersFor, resolveRoomUrl } from './src/server/services/streamResolve'

const PORT = Number(process.env.PORT || 3000)
const isProd = process.env.NODE_ENV === 'production'

const app = express()
app.use(express.json({ limit: '25mb' }))

function wrap(handler: (req: Request, res: Response) => Promise<unknown> | unknown) {
  return async (req: Request, res: Response) => {
    try {
      const result = await handler(req, res)
      if (!res.headersSent) {
        res.json(result === undefined ? { ok: true } : result)
      }
    } catch (err) {
      const message = (err as Error)?.message || 'Error interno del servidor'
      if (!res.headersSent) {
        res.status(400).json({ error: message })
      }
    }
  }
}

function clearCaches() {
  clearLiveCache()
  clearCategoryCache()
  clearHomeCache()
}

/* ---------- Información general ---------- */
app.get('/api/info', wrap((): AppInfo => ({
  version: '0.1.0-web',
  electron: 'Web',
  chrome: 'Navegador',
  node: process.versions.node,
  platform: `${process.platform} ${process.arch}`,
  userData: getDataDir()
})))

/* ---------- Configuración ---------- */
app.get('/api/settings', wrap(() => getSettings()))
app.post('/api/settings', wrap((req) => saveSettings(req.body ?? {})))

/* ---------- Fuentes de configuración ---------- */
app.get('/api/sources', wrap(() => listSources()))
app.post('/api/sources', wrap(async (req) => {
  const result = await addSource(req.body ?? {})
  clearCaches()
  return result
}))
app.patch('/api/sources/:id', wrap(async (req) => {
  const result = await updateSource(req.params.id, req.body ?? {})
  clearCaches()
  return result
}))
app.delete('/api/sources/:id', wrap(async (req) => {
  await removeSource(req.params.id)
  clearCaches()
  return { ok: true }
}))
app.post('/api/sources/:id/sync', wrap(async (req) => {
  const result = await syncSource(req.params.id)
  clearCaches()
  return result
}))
app.post('/api/sources/sync-all', wrap(async () => {
  const result = await syncAll()
  clearCaches()
  return result
}))
app.post('/api/sources/upload', wrap((req) => {
  const name = String(req.body?.name || 'config.json').replace(/[^a-zA-Z0-9._-]/g, '_')
  const content = String(req.body?.content || '')
  if (!content.trim()) throw new Error('El archivo JSON está vacío')
  // Validar JSON antes de guardar
  JSON.parse(content)
  const dir = join(getDataDir(), 'uploads')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${Date.now()}-${name.endsWith('.json') ? name : `${name}.json`}`)
  writeFileSync(file, content, 'utf8')
  return { path: file }
}))
app.get('/api/sources/presets', wrap(() => listPresets()))
app.post('/api/sources/presets/:id', wrap(async (req) => {
  const result = await addPreset(req.params.id)
  clearCaches()
  return result
}))

/* ---------- Sitios ---------- */
app.get('/api/sites', wrap(() => getSites()))
app.post('/api/sites/:key/enabled', wrap((req) => setSiteEnabled(req.params.key, Boolean(req.body?.enabled))))
app.post('/api/sites/bulk-enabled', wrap((req) => {
  const keys = Array.isArray(req.body?.keys) ? req.body.keys : []
  return setSitesEnabled(keys, Boolean(req.body?.enabled))
}))
app.post('/api/sites/:key/test', wrap((req) => testSite(req.params.key)))

/* ---------- Búsqueda agregada (SSE para progreso en vivo) ---------- */
app.post('/api/search/run', async (req, res) => {
  const wd = String(req.body?.wd ?? '')
  const options = (req.body?.options ?? {}) as SearchOptions
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  const send = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    }
  }

  let closed = false
  res.on('close', () => {
    closed = true
  })

  try {
    const response = await searchAll(wd, options, (result, done, total) => {
      if (!closed) send('progress', { wd, done, total, result })
    })
    send('done', response)
  } catch (err) {
    send('error', { error: (err as Error)?.message || 'Error en la búsqueda' })
  } finally {
    if (!res.writableEnded) res.end()
  }
})
app.post('/api/search/cancel', wrap(() => {
  cancelSearch()
  return { ok: true }
}))

/* ---------- Detalle, Categorías, Inicio ---------- */
app.get('/api/detail', wrap((req) => {
  const siteKey = String(req.query.siteKey ?? '')
  const vodId = String(req.query.vodId ?? '')
  return getVodDetail(siteKey, vodId)
}))
app.get('/api/category', wrap(() => listCategories()))
app.get('/api/category/browse', wrap((req) => {
  const bucket = String(req.query.bucket ?? '')
  const sub = String(req.query.sub ?? '')
  const page = Number(req.query.page ?? 1) || 1
  return browseCategory(bucket, sub, page)
}))
app.get('/api/home/sections', wrap((req) => listHomeSections(req.query.force === '1' || req.query.force === 'true')))

/* ---------- TV en vivo ---------- */
app.get('/api/live', wrap((req) => loadLive(req.query.force === '1' || req.query.force === 'true')))
app.post('/api/live/resolve', wrap((req) => resolveRoomUrl(String(req.body?.url ?? ''))))
app.get('/api/live/health', wrap(() => getHealth()))
app.post('/api/live/probe', wrap((req) => {
  const urls = Array.isArray(req.body?.urls) ? req.body.urls : []
  const options = req.body?.options ?? {}
  return probeLines(urls, options)
}))
app.delete('/api/live/health', wrap(() => clearHealth()))

/* ---------- Biblioteca (Favoritos e Historial) ---------- */
app.get('/api/library', wrap(() => getLibrary()))
app.post('/api/library/favorites/toggle', wrap((req) => toggleFavorite(req.body as Omit<FavoriteItem, 'addedAt'>)))
app.delete('/api/library/favorites', wrap((req) => removeFavorite(String(req.query.key ?? req.body?.key ?? ''))))
app.delete('/api/library/favorites/all', wrap(() => clearFavorites()))
app.post('/api/library/history', wrap((req) => recordHistory(req.body as Omit<HistoryItem, 'updatedAt'>)))
app.delete('/api/library/history', wrap((req) => removeHistoryGroup(String(req.query.key ?? req.body?.key ?? ''))))
app.delete('/api/library/history/all', wrap(() => clearHistory()))

/* ---------- Reproductor externo (aviso web) ---------- */
app.get('/api/player/detect', wrap(() => detectPlayers()))
app.post('/api/player/open', wrap((req) => openInPlayer(String(req.body?.url ?? ''), String(req.body?.title ?? ''))))

/* ---------- Interfaces de análisis (parsers) ---------- */
app.get('/api/parse', wrap(() => listParses()))
app.post('/api/parse/resolve', wrap((req) => resolvePlayUrl(String(req.body?.url ?? ''), req.body?.options ?? {})))
app.post('/api/parse/test', wrap((req) => testParse(String(req.body?.url ?? ''), req.body?.target ? String(req.body.target) : undefined)))
app.post('/api/parse', wrap((req) => addParse(req.body ?? {})))
app.delete('/api/parse', wrap((req) => removeParse(String(req.query.url ?? req.body?.url ?? ''))))
app.post('/api/parse/reset-stats', wrap(() => resetParseStats()))

/* ---------- Resumen IA del episodio (Gemini Interactions API) ---------- */
app.post('/api/ai/summary', wrap((req) => summarizeEpisode(req.body as AiSummaryInput)))
app.post('/api/ai/summary-visual', wrap((req) => {
  const input = req.body?.input as AiSummaryInput
  const frames = (Array.isArray(req.body?.frames) ? req.body.frames : []) as AiFrame[]
  return summarizeEpisodeVisual(input, frames)
}))

/* ---------- Proxy multimedia (CORS + Referer + reescritura m3u8) ---------- */
function rewriteM3u8(body: string, baseUrl: string): string {
  const toProxy = (raw: string): string => {
    const trimmed = raw.trim()
    if (!trimmed || trimmed.startsWith('data:')) return trimmed
    try {
      const abs = new URL(trimmed, baseUrl).toString()
      if (!/^https?:\/\//i.test(abs)) return trimmed
      return `/api/proxy?url=${encodeURIComponent(abs)}`
    } catch {
      return trimmed
    }
  }
  return body
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return line
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/gi, (_m, uri) => `URI="${toProxy(uri)}"`)
      }
      return toProxy(trimmed)
    })
    .join('\n')
}

app.get('/api/proxy', async (req, res) => {
  const target = String(req.query.url ?? '').trim()
  if (!/^https?:\/\//i.test(target)) {
    res.status(400).send('URL inválida')
    return
  }
  try {
    const extra = headersFor(target) ?? {}
    const reqHeaders: Record<string, string> = {
      'user-agent': DEFAULT_UA,
      accept: '*/*',
      ...extra
    }
    if (req.headers.range) reqHeaders.range = String(req.headers.range)

    const upstream = await fetch(target, {
      headers: reqHeaders,
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000)
    })

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream'
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Content-Type')

    const isM3u8 =
      /mpegurl/i.test(contentType) ||
      /\.m3u8(\?|$)/i.test(target) ||
      /\.m3u8(\?|$)/i.test(upstream.url || '')

    if (isM3u8 && upstream.ok) {
      const text = await upstream.text()
      if (text.includes('#EXTM3U')) {
        res.status(upstream.status)
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8')
        res.send(rewriteM3u8(text, upstream.url || target))
        return
      }
      res.status(upstream.status)
      res.setHeader('Content-Type', contentType)
      res.send(text)
      return
    }

    res.status(upstream.status)
    res.setHeader('Content-Type', contentType)
    const contentLength = upstream.headers.get('content-length')
    const contentRange = upstream.headers.get('content-range')
    const acceptRanges = upstream.headers.get('accept-ranges')
    if (contentLength) res.setHeader('Content-Length', contentLength)
    if (contentRange) res.setHeader('Content-Range', contentRange)
    if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges)

    const arrayBuffer = await upstream.arrayBuffer()
    res.send(Buffer.from(arrayBuffer))
  } catch (err) {
    res.status(502).send((err as Error)?.message || 'Error al obtener recurso remoto')
  }
})

async function start() {
  await hydrate()
  await ensureBundledSources()

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    })
    app.use(vite.middlewares)
  } else {
    const distDir = resolve(process.cwd(), 'dist')
    app.use(express.static(distDir))
    app.get('*', (_req, res) => {
      res.sendFile(join(distDir, 'index.html'))
    })
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[TVBox Desktop ES] Servidor iniciado en http://0.0.0.0:${PORT}`)
  })

  const shutdown = async () => {
    await flushStore()
    server.close(() => process.exit(0))
  }
  process.on('SIGTERM', () => void shutdown())
  process.on('SIGINT', () => void shutdown())
}

void start()
