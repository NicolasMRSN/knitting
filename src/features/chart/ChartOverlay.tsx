import { memo } from 'react'
import { colLeft, type ChartGeometry } from '../../domain/charts'
import type { RowMarkerMode } from '../../domain/projects'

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
  readonly sample?: { readonly row: number; readonly stitch: number } | null
  readonly mode: RowMarkerMode
}

/** Rang surligné (ou tout assombri sauf le rang), colonne en cours et case courante. */
export function RowOverlay({ geometry, row, stitch, mode, sample = null }: RowOverlayProps) {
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
        />
      )}
      {mode !== 'off' && (
        <rect className={`row-highlight ${mode}`} x={0} y={rowY} width={width} height={cellHeight} />
      )}
      <rect className="col-band" x={colX} y={0} width={cellWidth} height={height} />
      <line className="col-line" x1={colX + cellWidth / 2} y1={0} x2={colX + cellWidth / 2} y2={height} />
      <rect className="here-cell" x={colX} y={rowY} width={cellWidth} height={cellHeight} />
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
