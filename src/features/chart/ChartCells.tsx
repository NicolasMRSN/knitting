import { memo, useMemo, type ReactNode } from 'react'
import {
  colLeft,
  resolveRow,
  runs,
  type Chart,
  type MagicMarker,
  type Overrides,
} from '../../domain/charts'
import { CELL_HEIGHT, CELL_WIDTH } from './demoChart'

interface ChartCellsProps {
  readonly chart: Chart
  readonly markers: readonly MagicMarker[]
  readonly overrides: Overrides
  readonly showRunCounts: boolean
  /** Très dézoomé : symboles renforcés (le quadrillage, lui, reste). */
  readonly lowDetail: boolean
}

const RUN_PILL_HEIGHT = 19
const RUN_PILL_PADDING = 14
const RUN_DIGIT_WIDTH = 9

/** Symbole dessiné en forme, jamais en texte (CLAUDE.md règle 9). */
function symbolShape(symbol: string, x: number, y: number, lowDetail: boolean): ReactNode {
  const cx = x + CELL_WIDTH / 2
  const cy = y + CELL_HEIGHT / 2
  switch (symbol) {
    case 'd':
      return <circle key="s" className="sym-fill" cx={cx} cy={cy} r={lowDetail ? 8.5 : 6} />
    case 'o':
      return (
        <circle
          key="s"
          className="sym-stroke"
          cx={cx}
          cy={cy}
          r={lowDetail ? 9 : 6.2}
          strokeWidth={lowDetail ? 4.5 : 2.6}
        />
      )
    case 'k':
      return (
        <line
          key="s"
          className="sym-stroke"
          x1={x + 4}
          y1={y + CELL_HEIGHT - 3}
          x2={x + CELL_WIDTH - 4}
          y2={y + 3}
          strokeWidth={lowDetail ? 4.5 : 3}
          strokeLinecap="round"
        />
      )
    default:
      return null
  }
}

/**
 * Couleurs des marqueurs, symboles et nombres sur les suites. Mémoïsé : changer de rang ou
 * de colonne ne redessine pas les 1 920 cases.
 */
export const ChartCells = memo(function ChartCells({
  chart,
  markers,
  overrides,
  showRunCounts,
  lowDetail,
}: ChartCellsProps) {
  const layers = useMemo(() => {
    const fills: ReactNode[] = []
    const symbols: ReactNode[] = []
    const pills: ReactNode[] = []
    const span = { cols: chart.cols, cellWidth: CELL_WIDTH }
    const markerOf = new Map(markers.map((marker) => [marker.id, marker]))
    for (let row = 1; row <= chart.rows; row++) {
      const y = (chart.rows - row) * CELL_HEIGHT
      const resolved = resolveRow(chart, markers, overrides, row)
      resolved.forEach((markerId, index) => {
        const x = colLeft(span, index + 1)
        const marker = markerId ? markerOf.get(markerId) : undefined
        if (marker) {
          const fillOpacity = marker.opacity === undefined || marker.opacity >= 100 ? undefined : marker.opacity / 100
          fills.push(
            <rect key={`f${row},${index}`} x={x} y={y} width={CELL_WIDTH} height={CELL_HEIGHT} fill={marker.color} fillOpacity={fillOpacity} />,
          )
        }
        const symbol = chart.cells[row - 1]?.[index] ?? 'e'
        const shape = symbolShape(symbol, x, y, lowDetail)
        if (shape) symbols.push(<g key={`s${row},${index}`}>{shape}</g>)
      })
      if (showRunCounts) {
        for (const run of runs(resolved)) {
          const label = String(run.length)
          const width = RUN_PILL_PADDING + label.length * RUN_DIGIT_WIDTH
          const cx = (chart.cols - (run.start - 1 + run.length / 2)) * CELL_WIDTH
          const cy = y + CELL_HEIGHT / 2
          pills.push(
            <g key={`r${row},${run.start}`} className="run-count">
              <rect x={cx - width / 2} y={cy - RUN_PILL_HEIGHT / 2} width={width} height={RUN_PILL_HEIGHT} rx={RUN_PILL_HEIGHT / 2} />
              <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central">
                {label}
              </text>
            </g>,
          )
        }
      }
    }
    return { fills, symbols, pills }
  }, [chart, markers, overrides, showRunCounts, lowDetail])

  return (
    <g>
      <g>{layers.fills}</g>
      <g>{layers.symbols}</g>
      <g>{layers.pills}</g>
    </g>
  )
})
