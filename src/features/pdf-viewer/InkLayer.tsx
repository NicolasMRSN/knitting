import {
  strokePathData,
  strokeWidth,
  type InkKind,
  type InkPoint,
  type InkSize,
  type Region,
  type Stroke,
} from '../../domain/documents'
import type { Size } from '../../domain/charts'

/** Le surligneur laisse voir le texte dessous ; le stylo est franc. */
const HIGHLIGHTER_OPACITY = 0.35

/** Trait en cours de tracé : pas encore enregistré, donc sans identifiant. */
export interface LiveStroke {
  readonly kind: InkKind
  readonly size: InkSize
  readonly color: string
  readonly points: readonly InkPoint[]
}

interface InkLayerProps {
  readonly strokes: readonly Stroke[]
  readonly page: number
  /** Taille de la page en points : les traits sont tracés dans ce repère. */
  readonly pageSize: Size
  /** Zone de la page affichée (la page entière, ou une capture). */
  readonly region: Region
  readonly live?: LiveStroke | null
}

function InkPath({ stroke, pageSize, d }: { stroke: LiveStroke; pageSize: Size; d: string }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={stroke.color}
      strokeWidth={strokeWidth(stroke.kind, stroke.size) * pageSize.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={stroke.kind === 'highlighter' ? HIGHLIGHTER_OPACITY : undefined}
    />
  )
}

/**
 * Les gribouillis d'une page, en SVG par-dessus le canvas du PDF. Dessinés dans le repère de la page
 * (en points) : la fenêtre du SVG est la zone affichée, donc ils suivent le zoom comme la page et
 * restent nets. Aucun toucher n'est capté ici : tout passe par la surface de la vue.
 */
export function InkLayer({ strokes, page, pageSize, region, live = null }: InkLayerProps) {
  const onPage = strokes.filter((stroke) => stroke.page === page).sort((a, b) => a.createdAt - b.createdAt)
  const { width, height } = pageSize
  return (
    <svg
      className="notes-ink"
      aria-hidden="true"
      viewBox={`${region.x * width} ${region.y * height} ${region.w * width} ${region.h * height}`}
      preserveAspectRatio="none"
    >
      {onPage.map((stroke) => (
        <InkPath key={stroke.id} stroke={stroke} pageSize={pageSize} d={strokePathData(stroke, pageSize)} />
      ))}
      {live && live.points.length > 0 && <InkPath stroke={live} pageSize={pageSize} d={strokePathData(live, pageSize)} />}
    </svg>
  )
}
