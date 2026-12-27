import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ConfigSource, SourcePresetInfo } from '@shared/types'
import { addSource, listSources, syncSource } from './sources'
import { getDataDir, readStore, writeStore } from './store'

const BUNDLED_FLAG = 'bundled-sources'

export interface SourcePreset {
  id: string
  name: string
  desc: string
  siteCount: number
  liveCount: number
  config: {
    format: string
    name: string
    note: string
    sites: Record<string, unknown>[]
    lives: Record<string, unknown>[]
    tvboxDesktop?: Record<string, unknown>
  }
}

const PUBLIC_CMS: SourcePreset = {
  id: 'public-cms',
  name: 'Fuentes públicas disponibles (AppleCMS)',
  desc: '5 APIs públicas de recopilación MacCMS v10 + 1 lista de TV en vivo IPv4. Estas fuentes pueden dejar de funcionar con el tiempo; su estado se muestra en «Fuentes» y «TV en vivo».',
  siteCount: 5,
  liveCount: 1,
  config: {
    format: 'tvbox-desktop/1',
    name: 'Fuentes públicas disponibles (AppleCMS)',
    note: 'Interfaces públicas estándar /api.php/provide/vod de AppleCMS v10 y una fuente de TV en vivo IPv4 en formato txt.',
    sites: [
      {
        key: 'ffzy',
        name: 'Feifan (FFZY)',
        type: 'cms',
        api: 'https://api.ffzyapi.com/api.php/provide/vod',
        searchable: 1
      },
      {
        key: 'lzi',
        name: 'Liangzi (LZI)',
        type: 'cms',
        api: 'https://cj.lziapi.com/api.php/provide/vod',
        searchable: 1
      },
      {
        key: 'dyttzy',
        name: 'DYTTZY',
        type: 'cms',
        api: 'https://caiji.dyttzyapi.com/api.php/provide/vod',
        searchable: 1
      },
      {
        key: 'guangsu',
        name: 'Guangsu',
        type: 'cms',
        api: 'https://api.guangsuapi.com/api.php/provide/vod',
        searchable: 1
      },
      {
        key: 'subo',
        name: 'Subo',
        type: 'cms',
        api: 'https://subocaiji.com/api.php/provide/vod',
        searchable: 1
      }
    ],
    lives: [
      {
        name: 'TV en vivo pública · IPv4 (txt)',
        type: 0,
        url: 'https://live.zbds.top/tv/iptv4.txt'
      }
    ],
    tvboxDesktop: {
      home: {
        sections: [
          { title: 'Películas · Recientes', site: 'dyttzy' },
          { title: 'Películas · Acción', site: 'ffzy', typeId: 6 },
          { title: 'Series · Estrenos', site: 'lzi', typeId: 13 },
          { title: 'Anime · Japón', site: 'guangsu', typeId: 42 },
          { title: 'Variedades · Recientes', site: 'subo' }
        ]
      }
    }
  }
}

export const SOURCE_PRESETS: SourcePreset[] = [PUBLIC_CMS]

export function listPresets(): SourcePresetInfo[] {
  return SOURCE_PRESETS.map(({ id, name, desc, siteCount, liveCount }) => ({
    id,
    name,
    desc,
    siteCount,
    liveCount
  }))
}

export async function addPreset(id: string): Promise<ConfigSource> {
  const preset = SOURCE_PRESETS.find((p) => p.id === id)
  if (!preset) throw new Error('Esta suscripción predefinida no existe')
  const dir = join(getDataDir(), 'presets')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${preset.id}.json`)
  writeFileSync(file, JSON.stringify(preset.config, null, 2), 'utf8')

  const existing = await listSources()
  const already = existing.find((s) => s.url === file)
  if (already) throw new Error('Esta suscripción predefinida ya fue agregada')

  return addSource({ name: preset.name, url: file, kind: 'file' })
}

export async function ensureBundledSources(): Promise<boolean> {
  if (SOURCE_PRESETS.length === 0) return false
  if (await readStore<boolean>(BUNDLED_FLAG, false)) return false
  const existing = await listSources()
  if (existing.length) {
    await writeStore(BUNDLED_FLAG, true)
    return false
  }
  try {
    const source = await addPreset(SOURCE_PRESETS[0].id)
    await writeStore(BUNDLED_FLAG, true)
    // Sincroniza en segundo plano para no bloquear el arranque del servidor
    void syncSource(source.id).catch((err) => {
      console.warn('[presets] Error al sincronizar fuente inicial:', err)
    })
    return true
  } catch (err) {
    console.error('[presets] No se pudo guardar la suscripción inicial:', err)
    return false
  }
}
