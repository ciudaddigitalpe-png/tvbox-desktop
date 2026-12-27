import { useEffect, useState } from 'react'
import { proxyMediaUrl } from '@/api/client'

interface PosterProps {
  src?: string
  name: string
  className?: string
}

/**
 * Póster con proxy CORS/Referer automático y fallback elegante si la imagen falla.
 */
export function Poster({ src, name, className = '' }: PosterProps): JSX.Element {
  const [stage, setStage] = useState<'proxy' | 'direct' | 'failed'>('proxy')

  useEffect(() => {
    setStage('proxy')
  }, [src])

  const resolvedSrc = !src
    ? ''
    : stage === 'proxy'
      ? proxyMediaUrl(src)
      : stage === 'direct'
        ? src
        : ''

  const usable = Boolean(resolvedSrc) && stage !== 'failed'

  return (
    <div className={`poster ${className}`}>
      {usable ? (
        <img
          src={resolvedSrc}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setStage((s) => (s === 'proxy' ? 'direct' : 'failed'))}
        />
      ) : (
        <span className="poster-fallback">{(name || '?').trim().slice(0, 1)}</span>
      )}
    </div>
  )
}
