export const ROOM_URL_RE = /^(huya|douyin):\/\/(\d+)$/i

export function isRoomUrl(url: string): boolean {
  return ROOM_URL_RE.test((url ?? '').trim())
}

export function roomPlatform(url: string): string | null {
  const m = (url ?? '').trim().match(ROOM_URL_RE)
  if (!m) return null
  return m[1].toLowerCase() === 'huya' ? 'Huya' : 'Douyin'
}

export function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test((url ?? '').trim())
}
