import { promises as fs } from 'node:fs'
import { join } from 'node:path'

/** Directorio local de datos (reemplaza app.getPath('userData') de Electron) */
export function getDataDir(): string {
  return process.env.TVBOX_DATA_DIR || join(process.cwd(), 'data')
}

const memory = new Map<string, unknown>()
const dirty = new Set<string>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()
const DEBOUNCE_MS = 200

function fileOf(name: string): string {
  return join(getDataDir(), `${name}.json`)
}

export async function readStore<T>(name: string, fallback: T): Promise<T> {
  if (memory.has(name)) return memory.get(name) as T
  try {
    const text = await fs.readFile(fileOf(name), 'utf-8')
    const data = JSON.parse(text) as T
    memory.set(name, data)
    return data
  } catch {
    memory.set(name, fallback)
    return fallback
  }
}

export function writeStore<T>(name: string, data: T): void {
  memory.set(name, data)
  dirty.add(name)
  const old = timers.get(name)
  if (old) clearTimeout(old)
  timers.set(
    name,
    setTimeout(() => {
      void flushStore(name)
    }, DEBOUNCE_MS)
  )
}

export async function flushStore(name?: string): Promise<void> {
  const names = name ? [name] : [...dirty]
  await Promise.all(
    names.map(async (n) => {
      if (!dirty.has(n)) return
      dirty.delete(n)
      const t = timers.get(n)
      if (t) {
        clearTimeout(t)
        timers.delete(n)
      }
      try {
        await fs.mkdir(getDataDir(), { recursive: true })
        const tmp = `${fileOf(n)}.tmp`
        await fs.writeFile(tmp, JSON.stringify(memory.get(n), null, 2), 'utf-8')
        await fs.rename(tmp, fileOf(n))
      } catch (err) {
        console.error(`[store] Error al escribir ${n}.json`, err)
      }
    })
  )
}

export function storePath(name: string): string {
  return fileOf(name)
}
