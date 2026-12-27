/** Tiempo relativo: ahora mismo / hace 5 min / hace 3 h / hace 2 d / fecha */
export function relativeTime(ts: number): string {
  if (!ts) return 'Nunca sincronizado'
  const diff = Date.now() - ts
  if (diff < 60_000) return 'ahora mismo'
  if (diff < 3_600_000) return `hace ${Math.floor(diff / 60_000)} min`
  if (diff < 86_400_000) return `hace ${Math.floor(diff / 3_600_000)} h`
  if (diff < 7 * 86_400_000) return `hace ${Math.floor(diff / 86_400_000)} d`
  return new Date(ts).toLocaleDateString('es-ES')
}

/** Segundos a reloj: 95 → 1:35, 4000 → 1:06:40 */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const m = Math.floor(s / 60)
  const h = Math.floor(m / 60)
  const mm = String(m % 60).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`
}

export function watchPercent(item: { position: number; duration: number }): number | null {
  if (!item.duration || item.duration <= 0) return null
  return Math.min(100, Math.max(0, Math.round((item.position / item.duration) * 100)))
}

export function ellipsis(text: string, head = 42, tail = 18): string {
  if (!text) return ''
  if (text.length <= head + tail + 3) return text
  return `${text.slice(0, head)}…${text.slice(-tail)}`
}
