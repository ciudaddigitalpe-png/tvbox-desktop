import { Link } from 'react-router-dom'
import type { Vod } from '@shared/types'
import { Poster } from '@/components/Poster'

export function VodCard({
  vod
}: {
  vod: Vod & { alternatives?: Vod[]; allSiteKeys?: string[] }
}): JSX.Element {
  const target = { pathname: `/detail/${encodeURIComponent(vod.siteKey)}/${encodeURIComponent(vod.vod_id)}` }
  const altCount = vod.allSiteKeys?.length ?? 1
  return (
    <Link className="vod-card" to={target}>
      <Poster src={vod.vod_pic} name={vod.vod_name} />
      <div className="vod-card-body">
        <div className="vod-card-title" title={vod.vod_name}>
          {vod.vod_name}
        </div>
        <div className="vod-card-meta">
          {vod.vod_remarks ? <span className="vod-card-remarks">{vod.vod_remarks}</span> : null}
          {vod.vod_score && Number(vod.vod_score) > 0 ? (
            <span className="vod-card-score">{vod.vod_score}</span>
          ) : null}
        </div>
      </div>
      <div className="vod-card-footer">
        <span className="tag tag-outline" title={(vod.alternatives ?? []).map((a) => a.siteName).join(', ') || vod.siteName}>
          {vod.siteName}
        </span>
        {altCount > 1 ? (
          <span
            className="tag tag-accent"
            title={`Fuentes disponibles: ${(vod.alternatives ?? []).map((a) => a.siteName).join(', ')}`}
          >
            {altCount} fuentes
          </span>
        ) : null}
      </div>
    </Link>
  )
}
