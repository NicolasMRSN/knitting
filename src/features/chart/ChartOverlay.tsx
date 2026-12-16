import { memo } from 'react'
import { colLeft, type ChartGeometry } from '../../domain/charts'
import { tint, type MarkerColors, type RowMarkerMode } from '../../domain/projects'

const BAND_ALPHA = 0.3
const VEIL_ALPHA = 0.38

interface GridLinesProps {
  readonly geometry: ChartGeometry
}

/**
 * Quadrillage au-dessus des couleurs : son épaisseur vaut `1,1 px × --ik` (--ik = 1 / zoom, posé
 * par ChartView), donc constante à l'écran quel que soit le zoom ; il ne disparaît jamais
 * (CLAUDE.md règle 9). Les traits de repère (rang, colonne) suivent la même règle.
 */
export const GridLines = memo(function GridLines({ geometry }: GridLinesProps) {
  const { cols, rows, cellWidth, cellHeight } = geometry
  const width = cols * cellWidth
  const height = rows * cellHeight
  let path = ''
  for (let c = 0; c <= cols; c++) path += `M${c * cellWidth} 0V${height}`
  for (let r = 0; r <= rows; r++) path += `M0 ${r * cellHeight}H${width}`
  return <path className="grid-lines" d={path} />
})

interface RowOverlayProps {
  readonly geometry: ChartGeometry
  readonly row: number
  readonly stitch: number
  /** Place du trait de colonne dans la case (0 à 1). */
  readonly offset: number
  /** Marqueur de colonne masqué : ni trait ni case courante. */
  readonly columnHidden?: boolean
  readonly colors: MarkerColors
  readonly sample?: { readonly row: number; readonly stitch: number } | null
  readonly mode: RowMarkerMode
}

/** Rang surligné (ou tout voilé sauf le rang), trait de colonne et case courante. */
export function RowOverlay({ geometry, row, stitch, offset, columnHidden = false, colors, mode, sample = null }: RowOverlayProps) {
  const { cols, rows, cellWidth, cellHeight } = geometry
  const width = cols * cellWidth
  const height = rows * cellHeight
  const rowY = (rows - row) * cellHeight
  const colX = colLeft(geometry, stitch)
  return (
    <g>
      {mode === 'inverted' && (
        <path
          className="row-dim"
          fillRule="evenodd"
          d={`M0 0H${width}V${height}H0ZM0 ${rowY}V${rowY + cellHeight}H${width}V${rowY}Z`}
          style={{ fill: tint(colors.veil, VEIL_ALPHA) }}
        />
      )}
      {mode === 'band' && (
        <rect className="row-highlight" x={0} y={rowY} width={width} height={cellHeight} style={{ fill: tint(colors.row, BAND_ALPHA), stroke: colors.row }} />
      )}
      {!columnHidden && (
        <>
          <line className="col-line" x1={colX + cellWidth * offset} y1={0} x2={colX + cellWidth * offset} y2={height} style={{ stroke: colors.column }} />
          <rect className="here-cell" x={colX} y={rowY} width={cellWidth} height={cellHeight} />
        </>
      )}
      {sample && (
        <rect
          className="sample-cell"
          x={colLeft(geometry, sample.stitch)}
          y={(rows - sample.row) * cellHeight}
          width={cellWidth}
          height={cellHeight}
        />
      )}
    </g>
  )
}
