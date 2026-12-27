import { useRef, useState } from 'react'
import type { AiFrame, AiSummaryInput, AiSummaryResult } from '@shared/types'
import { Icon } from '@/components/icons'
import { formatClock } from '@/utils/format'
import { captureFrames, planFrames, type FrameProgress } from '@/utils/frames'

interface Props {
  input: AiSummaryInput
  hasKey?: boolean
  getVideo: () => HTMLVideoElement | null
}

const INTERVAL = 20
const MAX_FRAMES = 40
const SEND_FRAMES = MAX_FRAMES

type Phase = 'idle' | 'capture' | 'summarize'

export function AiSummary({ input, getVideo }: Props): JSX.Element {
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState<FrameProgress | null>(null)
  const [frames, setFrames] = useState<AiFrame[]>([])
  const [mode, setMode] = useState<'visual' | 'text'>('visual')
  const [result, setResult] = useState<AiSummaryResult | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const cancelRef = useRef({ current: false })

  const busy = phase !== 'idle'

  const idle = (): void => {
    setPhase('idle')
    setProgress(null)
    cancelRef.current = { current: false }
  }

  const reset = (): void => {
    idle()
    setResult(null)
    setError('')
    setCopied(false)
    setFrames([])
  }

  const runText = async (): Promise<void> => {
    setMode('text')
    setResult(null)
    setError('')
    setCopied(false)
    setPhase('summarize')
    try {
      setResult(await window.api.ai.summarize(input))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      idle()
    }
  }

  const runVisual = async (): Promise<void> => {
    const video = getVideo()
    if (!video) {
      setError('El reproductor aún no está listo. Espera a que aparezca la imagen o pulsa «Solo ficha».')
      return
    }
    setMode('visual')
    setResult(null)
    setError('')
    setCopied(false)
    setFrames([])
    cancelRef.current = { current: false }
    setPhase('capture')

    let shots: AiFrame[] = []
    try {
      shots = await captureFrames(video, {
        interval: INTERVAL,
        maxFrames: MAX_FRAMES,
        width: 512,
        quality: 0.7,
        onProgress: setProgress,
        cancel: cancelRef.current
      })
    } catch (err) {
      setError((err as Error).message)
      idle()
      return
    }
    if (cancelRef.current.current || !shots.length) {
      idle()
      return
    }

    setFrames(shots)
    setPhase('summarize')
    try {
      setResult(await window.api.ai.summarizeVisual(input, shots.slice(0, SEND_FRAMES)))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      idle()
    }
  }

  const video0 = getVideo()
  const duration = video0 && Number.isFinite(video0.duration) ? video0.duration : 0
  const estimate = planFrames(duration, { interval: INTERVAL, maxFrames: MAX_FRAMES }).length

  const percent =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <div className="ai-block">
      <div className="ai-head">
        <div className="ai-head-text">
          <div className="ai-title">
            <Icon name="sparkle" size={14} /> Resumen IA del episodio
          </div>
          <div className="ai-sub text-3 fs-12">
            {input.epName} · Se genera solo cuando lo solicitas
          </div>
        </div>

        {result ? (
          <div className="hstack">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void navigator.clipboard.writeText(result.text).then(
                  () => setCopied(true),
                  () => setCopied(false)
                )
              }}
            >
              <Icon name="link" size={12} /> {copied ? 'Copiado' : 'Copiar'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => void runVisual()}
            >
              {busy ? <span className="spin" /> : <Icon name="refresh" size={12} />} Reanalizar
            </button>
            <button type="button" className="btn btn-sm" onClick={reset}>
              <Icon name="close" size={12} /> Cerrar
            </button>
          </div>
        ) : (
          <div className="hstack">
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => void runText()}
              title="Resume usando solo los metadatos de la serie, sin capturar fotogramas"
            >
              Solo ficha
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => void runVisual()}
            >
              {busy ? <span className="spin" /> : <Icon name="sparkle" size={13} />}
              {phase === 'capture' ? 'Capturando…' : phase === 'summarize' ? 'Analizando…' : 'Ver y resumir'}
            </button>
          </div>
        )}
      </div>

      {!result && !busy ? (
        <div className="ai-body ai-hint">
          Pulsa «Ver y resumir» para capturar un fotograma cada {INTERVAL} s
          {estimate ? ` (aprox. ${estimate} capturas)` : ''} y analizar lo que ocurre en pantalla.
          También puedes pulsar «Solo ficha» para un resumen rápido basado en la sinopsis y el episodio.
        </div>
      ) : null}

      {phase === 'capture' && progress ? (
        <div className="ai-body">
          <div className="ai-hint">
            <span className="spin" /> Capturando fotogramas {progress.done} / {progress.total} ·{' '}
            {formatClock(progress.at)} · {percent}%
          </div>
          <div className="ai-bar">
            <div className="ai-bar-fill" style={{ width: `${percent}%` }} />
          </div>
          <div className="ai-foot text-3 fs-12">
            No cierres esta página mientras termina la captura.
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginLeft: 8 }}
              onClick={() => {
                cancelRef.current.current = true
              }}
            >
              Detener
            </button>
          </div>
        </div>
      ) : null}

      {phase === 'summarize' && !result ? (
        <div className="ai-body ai-hint">
          <span className="spin" />{' '}
          {mode === 'visual'
            ? `Analizando ${frames.length || estimate} fotogramas del episodio…`
            : 'Generando el resumen a partir de la ficha…'}
        </div>
      ) : null}

      {error ? (
        <div className="ai-body">
          <div className="banner banner-danger">{error}</div>
        </div>
      ) : null}

      {result ? (
        <>
          <div className="ai-body ai-text">{result.text}</div>
          <div className="ai-foot text-3 fs-12">
            {(result.ms / 1000).toFixed(1)} s
            {mode === 'visual' && frames.length ? ` · ${frames.length} fotogramas` : ' · Solo ficha'} ·
            <span className="ai-warn"> Generado con IA; solo como referencia</span>
          </div>
        </>
      ) : null}
    </div>
  )
}
