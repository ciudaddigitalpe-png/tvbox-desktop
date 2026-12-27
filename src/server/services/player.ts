import type { PlayerInfo } from '@shared/types'

export const DEFAULT_PREFER = [
  'PotPlayer',
  'mpv',
  'VLC',
  'MPC-HC',
  'MPC-BE',
  'KMPlayer',
  'SMPlayer'
]

/** En la versión web el reproductor integrado se ejecuta en el navegador. */
export async function detectPlayers(): Promise<PlayerInfo[]> {
  return []
}

export async function resolvePlayer(): Promise<string | null> {
  return null
}

export interface OpenPlayerResult {
  player: string
  args: string[]
}

export async function openInPlayer(_rawUrl: string, _title = ''): Promise<OpenPlayerResult> {
  throw new Error(
    'Los reproductores externos (PotPlayer / mpv / VLC) solo están disponibles en la versión de escritorio local. Copia la URL o usa el reproductor web integrado.'
  )
}
