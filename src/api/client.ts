import type {
  AiFrame,
  AiSummaryInput,
  AiSummaryResult,
  AppInfo,
  AppSettings,
  CategoryBucket,
  CategoryPage,
  ConfigSource,
  FavoriteItem,
  HistoryItem,
  HomeSection,
  LibrarySnapshot,
  LiveHealth,
  LiveResolved,
  LiveResult,
  ParseInfo,
  ParseResult,
  ParseTestResult,
  PlayerInfo,
  SearchOptions,
  SearchProgress,
  SearchResponse,
  Site,
  SourcePresetInfo,
  TestResult,
  VodDetail
} from '@shared/types'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {})
    }
  })
  const text = await res.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }
  if (!res.ok) {
    const errMsg =
      (data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : null) || `HTTP ${res.status}`
    throw new Error(errMsg)
  }
  return data as T
}

const searchListeners = new Set<(progress: SearchProgress) => void>()

let activeSearchAbort: AbortController | null = null

export function proxyMediaUrl(url: string): string {
  const trimmed = (url ?? '').trim()
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('/api/')) {
    return trimmed
  }
  if (!/^https?:\/\//i.test(trimmed)) return trimmed
  return `/api/proxy?url=${encodeURIComponent(trimmed)}`
}

export const api = {
  info: (): Promise<AppInfo> => request<AppInfo>('/api/info'),
  openExternal: async (url: string): Promise<void> => {
    if (!/^https?:\/\//i.test(url)) return
    try {
      await navigator.clipboard?.writeText(url)
    } catch {
      // Sin acceso al portapapeles
    }
  },
  settings: {
    get: (): Promise<AppSettings> => request<AppSettings>('/api/settings'),
    set: (patch: Partial<AppSettings>): Promise<AppSettings> =>
      request<AppSettings>('/api/settings', {
        method: 'POST',
        body: JSON.stringify(patch)
      })
  },
  sources: {
    list: (): Promise<ConfigSource[]> => request<ConfigSource[]>('/api/sources'),
    add: (input: { name?: string; url: string; kind?: 'url' | 'file' }): Promise<ConfigSource> =>
      request<ConfigSource>('/api/sources', {
        method: 'POST',
        body: JSON.stringify(input)
      }),
    update: (
      id: string,
      patch: Partial<Pick<ConfigSource, 'name' | 'url' | 'enabled'>>
    ): Promise<ConfigSource> =>
      request<ConfigSource>(`/api/sources/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch)
      }),
    remove: (id: string): Promise<void> =>
      request<void>(`/api/sources/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    sync: (id: string): Promise<ConfigSource> =>
      request<ConfigSource>(`/api/sources/${encodeURIComponent(id)}/sync`, { method: 'POST' }),
    syncAll: (): Promise<ConfigSource[]> =>
      request<ConfigSource[]>('/api/sources/sync-all', { method: 'POST' }),
    pickFile: (): Promise<string | null> =>
      new Promise<string | null>((resolve) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = '.json,application/json'
        input.onchange = async () => {
          const file = input.files?.[0]
          if (!file) {
            resolve(null)
            return
          }
          try {
            const content = await file.text()
            const res = await request<{ path: string }>('/api/sources/upload', {
              method: 'POST',
              body: JSON.stringify({ name: file.name, content })
            })
            resolve(res.path)
          } catch {
            resolve(null)
          }
        }
        input.oncancel = () => resolve(null)
        input.click()
      }),
    presets: (): Promise<SourcePresetInfo[]> => request<SourcePresetInfo[]>('/api/sources/presets'),
    addPreset: (id: string): Promise<ConfigSource> =>
      request<ConfigSource>(`/api/sources/presets/${encodeURIComponent(id)}`, { method: 'POST' })
  },
  sites: {
    list: (): Promise<Site[]> => request<Site[]>('/api/sites'),
    setEnabled: (key: string, enabled: boolean): Promise<void> =>
      request<void>(`/api/sites/${encodeURIComponent(key)}/enabled`, {
        method: 'POST',
        body: JSON.stringify({ enabled })
      }),
    setAllEnabled: (keys: string[], enabled: boolean): Promise<void> =>
      request<void>('/api/sites/bulk-enabled', {
        method: 'POST',
        body: JSON.stringify({ keys, enabled })
      }),
    test: (key: string): Promise<TestResult> =>
      request<TestResult>(`/api/sites/${encodeURIComponent(key)}/test`, { method: 'POST' })
  },
  search: {
    run: async (wd: string, options?: SearchOptions): Promise<SearchResponse> => {
      activeSearchAbort?.abort()
      const controller = new AbortController()
      activeSearchAbort = controller
      const res = await fetch('/api/search/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wd, options }),
        signal: controller.signal
      })
      if (!res.ok || !res.body) {
        throw new Error(`Error al buscar (HTTP ${res.status})`)
      }
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let finalResponse: SearchResponse = { wd, ms: 0, total: 0, results: [] }

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const parts = buffer.split('\n\n')
        buffer = parts.pop() ?? ''
        for (const chunk of parts) {
          const lines = chunk.split('\n')
          let event = 'message'
          let dataStr = ''
          for (const line of lines) {
            if (line.startsWith('event:')) event = line.slice(6).trim()
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim()
          }
          if (!dataStr) continue
          const payload = JSON.parse(dataStr)
          if (event === 'progress') {
            for (const cb of searchListeners) cb(payload as SearchProgress)
          } else if (event === 'done') {
            finalResponse = payload as SearchResponse
          } else if (event === 'error') {
            throw new Error(payload?.error || 'Error durante la búsqueda')
          }
        }
      }
      return finalResponse
    },
    cancel: async (): Promise<void> => {
      activeSearchAbort?.abort()
      activeSearchAbort = null
      await request<void>('/api/search/cancel', { method: 'POST' }).catch(() => {})
    },
    onProgress: (cb: (progress: SearchProgress) => void): (() => void) => {
      searchListeners.add(cb)
      return () => {
        searchListeners.delete(cb)
      }
    }
  },
  detail: {
    get: (siteKey: string, vodId: string): Promise<VodDetail> =>
      request<VodDetail>(
        `/api/detail?siteKey=${encodeURIComponent(siteKey)}&vodId=${encodeURIComponent(vodId)}`
      )
  },
  category: {
    list: (): Promise<CategoryBucket[]> => request<CategoryBucket[]>('/api/category'),
    browse: (bucket: string, sub = '', page = 1): Promise<CategoryPage> =>
      request<CategoryPage>(
        `/api/category/browse?bucket=${encodeURIComponent(bucket)}&sub=${encodeURIComponent(sub)}&page=${encodeURIComponent(String(page))}`
      )
  },
  home: {
    sections: (force = false): Promise<HomeSection[]> =>
      request<HomeSection[]>(`/api/home/sections?force=${force ? '1' : '0'}`)
  },
  live: {
    load: (force = false): Promise<LiveResult> =>
      request<LiveResult>(`/api/live?force=${force ? '1' : '0'}`),
    resolve: (url: string): Promise<LiveResolved> =>
      request<LiveResolved>('/api/live/resolve', {
        method: 'POST',
        body: JSON.stringify({ url })
      }),
    health: (): Promise<Record<string, LiveHealth>> =>
      request<Record<string, LiveHealth>>('/api/live/health'),
    probe: (
      urls: string[],
      options?: { timeout?: number; force?: boolean }
    ): Promise<Record<string, LiveHealth>> =>
      request<Record<string, LiveHealth>>('/api/live/probe', {
        method: 'POST',
        body: JSON.stringify({ urls, options })
      }),
    clearHealth: (): Promise<Record<string, LiveHealth>> =>
      request<Record<string, LiveHealth>>('/api/live/health', { method: 'DELETE' })
  },
  library: {
    get: (): Promise<LibrarySnapshot> => request<LibrarySnapshot>('/api/library'),
    toggleFavorite: (input: Omit<FavoriteItem, 'addedAt'>): Promise<{ favorited: boolean }> =>
      request<{ favorited: boolean }>('/api/library/favorites/toggle', {
        method: 'POST',
        body: JSON.stringify(input)
      }),
    removeFavorite: (key: string): Promise<void> =>
      request<void>(`/api/library/favorites?key=${encodeURIComponent(key)}`, { method: 'DELETE' }),
    clearFavorites: (): Promise<void> =>
      request<void>('/api/library/favorites/all', { method: 'DELETE' }),
    record: (input: Omit<HistoryItem, 'updatedAt'>): Promise<void> =>
      request<void>('/api/library/history', {
        method: 'POST',
        body: JSON.stringify(input)
      }),
    removeHistory: (key: string): Promise<void> =>
      request<void>(`/api/library/history?key=${encodeURIComponent(key)}`, { method: 'DELETE' }),
    clearHistory: (): Promise<void> =>
      request<void>('/api/library/history/all', { method: 'DELETE' })
  },
  player: {
    detect: (): Promise<PlayerInfo[]> => request<PlayerInfo[]>('/api/player/detect'),
    open: (url: string, title: string): Promise<{ player: string; args: string[] }> =>
      request<{ player: string; args: string[] }>('/api/player/open', {
        method: 'POST',
        body: JSON.stringify({ url, title })
      })
  },
  parse: {
    list: (): Promise<ParseInfo[]> => request<ParseInfo[]>('/api/parse'),
    resolve: (url: string, options?: { flag?: string; prefer?: string }): Promise<ParseResult> =>
      request<ParseResult>('/api/parse/resolve', {
        method: 'POST',
        body: JSON.stringify({ url, options: options ?? {} })
      }),
    test: (url: string, target?: string): Promise<ParseTestResult> =>
      request<ParseTestResult>('/api/parse/test', {
        method: 'POST',
        body: JSON.stringify({ url, target })
      }),
    add: (input: { name?: string; type?: number; url: string; flags?: string[] }): Promise<ParseInfo[]> =>
      request<ParseInfo[]>('/api/parse', {
        method: 'POST',
        body: JSON.stringify(input)
      }),
    remove: (url: string): Promise<ParseInfo[]> =>
      request<ParseInfo[]>(`/api/parse?url=${encodeURIComponent(url)}`, { method: 'DELETE' }),
    resetStats: (): Promise<ParseInfo[]> =>
      request<ParseInfo[]>('/api/parse/reset-stats', { method: 'POST' })
  },
  ai: {
    summarize: (input: AiSummaryInput): Promise<AiSummaryResult> =>
      request<AiSummaryResult>('/api/ai/summary', {
        method: 'POST',
        body: JSON.stringify(input)
      }),
    summarizeVisual: (input: AiSummaryInput, frames: AiFrame[]): Promise<AiSummaryResult> =>
      request<AiSummaryResult>('/api/ai/summary-visual', {
        method: 'POST',
        body: JSON.stringify({ input, frames })
      })
  }
}

export type DesktopApi = typeof api

declare global {
  interface Window {
    api: DesktopApi
  }
}

window.api = api
