import Artplayer from 'artplayer'
import Hls from 'hls.js'
import { proxyMediaUrl } from '@/api/client'
import { isHls } from '@/utils/media'

function makeM3u8Loader() {
  return function playM3u8(video: HTMLVideoElement, url: string, art: Artplayer): void {
    const host = art as Artplayer & { hls?: Hls }
    if (host.hls) {
      host.hls.destroy()
      host.hls = undefined
    }
    if (Hls.isSupported()) {
      const hls = new Hls({
        maxBufferLength: 30,
        manifestLoadingTimeOut: 15000,
        abrEwmaDefaultEstimate: 4_000_000,
        manifestLoadingMaxRetry: 3,
        levelLoadingMaxRetry: 4,
        fragLoadingMaxRetry: 4
      })
      hls.loadSource(url)
      hls.attachMedia(video)
      host.hls = hls

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        if (data.levels.length < 2) return
        let best = 0
        let bestScore = (data.levels[0].height ?? 0) * 1e6 + (data.levels[0].bitrate ?? 0)
        for (let i = 1; i < data.levels.length; i++) {
          const score = (data.levels[i].height ?? 0) * 1e6 + (data.levels[i].bitrate ?? 0)
          if (score > bestScore) {
            best = i
            bestScore = score
          }
        }
        if (best > 0) hls.nextLevel = best
      })

      let recovered = 0
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return
        if (recovered < 2) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            recovered++
            hls.startLoad()
            return
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            recovered++
            hls.recoverMediaError()
            return
          }
        }
        art.notice.show = `Error de reproducción: ${data.details}`
      })
      art.on('destroy', () => hls.destroy())
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = url
    } else {
      art.notice.show = 'Tu navegador no admite reproducción HLS'
    }
  }
}

export interface ArtOptions {
  url: string
  referer?: string
  accent?: string
  poster?: string
  live?: boolean
}

export function createArt(el: HTMLDivElement, opts: ArtOptions): Artplayer {
  const hls = isHls(opts.url)
  const playUrl = proxyMediaUrl(opts.url)
  const posterUrl = opts.poster ? proxyMediaUrl(opts.poster) : undefined

  return new Artplayer({
    container: el,
    url: playUrl,
    ...(posterUrl ? { poster: posterUrl } : {}),
    ...(hls ? { type: 'm3u8' as const, customType: { m3u8: makeM3u8Loader() } } : {}),
    autoplay: true,
    volume: 0.8,
    pip: true,
    fullscreen: true,
    fullscreenWeb: true,
    setting: true,
    hotkey: true,
    playbackRate: !opts.live,
    aspectRatio: true,
    miniProgressBar: true,
    airplay: true,
    theme: opts.accent ?? '#2563EB',
    lang: 'es',
    i18n: {
      es: {
        'Video Info': 'Info del video',
        Close: 'Cerrar',
        'Video Load Failed': 'No se pudo cargar el video',
        Volume: 'Volumen',
        Play: 'Reproducir',
        Pause: 'Pausa',
        Rate: 'Velocidad',
        Mute: 'Silenciar',
        'Video Flip': 'Voltear',
        Horizontal: 'Horizontal',
        Vertical: 'Vertical',
        Reconnect: 'Reconectar',
        'Show Setting': 'Ajustes',
        'Hide Setting': 'Ocultar ajustes',
        Screenshot: 'Captura',
        'Play Speed': 'Velocidad',
        'Aspect Ratio': 'Proporción',
        Default: 'Por defecto',
        Normal: 'Normal',
        Open: 'Abrir',
        'Switch Video': 'Cambiar video',
        'Switch Subtitle': 'Cambiar subtítulo',
        Fullscreen: 'Pantalla completa',
        'Exit Fullscreen': 'Salir de pantalla completa',
        'Web Fullscreen': 'Pantalla completa web',
        'Exit Web Fullscreen': 'Salir de pantalla completa web',
        'Mini Player': 'Mini reproductor',
        'PIP Mode': 'Imagen en imagen',
        'Exit PIP Mode': 'Salir de PiP',
        'PIP Not Supported': 'PiP no compatible',
        'Fullscreen Not Supported': 'Pantalla completa no compatible',
        'Subtitle Offset': 'Ajuste de subtítulos',
        'Last Seen': 'Visto hasta',
        'Jump Play': 'Saltar a',
        AirPlay: 'AirPlay',
        'AirPlay Not Available': 'AirPlay no disponible'
      }
    },
    moreVideoAttr: { crossOrigin: 'anonymous' }
  })
}
