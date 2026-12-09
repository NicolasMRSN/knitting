import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { columnBand, markKey, markRuns, rowBand, type Corner, type GridMarks, type GridProposal } from '../../domain/pagegrid'

/** Un cran de flèche, et un cran de flèche avec Maj, en fractions de la page. */
const NUDGE = 0.005
const BIG_NUDGE = 0.02

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

const CORNER_LABEL: Record<Corner, string> = { topLeft: 'Coin haut gauche du cadre', bottomRight: 'Coin bas droit du cadre' }

interface GridOverlayProps extends GridProposal {
  /** `proposal` : à valider ; `manual` : à régler (poignées) ; `track` : rang surligné et colonne marquée ; `other` : une grille qu'on ne suit pas, en pointillés. */
  readonly mode: 'proposal' | 'manual' | 'track' | 'other'
  /** Rang de la grille (1 en bas) et colonne (1 à droite) à marquer, en suivi. */
  readonly row?: number
  readonly column?: number
  readonly onCorner?: (corner: Corner, x: number, y: number) => void
  /** Cases colorées à la main, et si les suites de plus de 3 cases portent leur nombre. */
  readonly marks?: GridMarks | undefined
  readonly showRuns?: boolean
  /** Numéros de rang et de colonne, hors de la grille (à n'activer que si la vue laisse de la marge autour). */
  readonly numbered?: boolean
  /** Nom de la grille, en `other`. */
  readonly label?: string
}

/** Au plus ~20 numéros par côté : au-delà, un sur deux, trois… (le 1 reste toujours). */
const MAX_LABELS = 20
const labelStep = (count: number): number => Math.ceil(count / MAX_LABELS)
const labelled = (n: number, count: number): boolean => n === 1 || n % labelStep(count) === 0

function Handle({ corner, x, y, onCorner }: { corner: Corner; x: number; y: number; onCorner: (corner: Corner, x: number, y: number) => void }) {
  const dragging = useRef<number | null>(null)

  const handleDown = (event: PointerEvent<HTMLButtonElement>) => {
    // Le toucher d'une poignée ne doit ni déplacer la page ni tracer : il n'arrive pas à la surface.
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragging.current = event.pointerId
  }

  const handleMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragging.current !== event.pointerId) return
    const rect = event.currentTarget.closest('.notes-page')?.getBoundingClientRect()
    if (rect) onCorner(corner, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
  }

  const handleKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const direction = ARROWS[event.key]
    if (!direction) return
    event.preventDefault()
    const step = event.shiftKey ? BIG_NUDGE : NUDGE
    onCorner(corner, x + direction[0] * step, y + direction[1] * step)
  }

  return (
    <button
      type="button"
      className="grid-handle"
      aria-label={CORNER_LABEL[corner]}
      style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={() => (dragging.current = null)}
      onPointerCancel={() => (dragging.current = null)}
      onKeyDown={handleKey}
    />
  )
}

/** Les filets du cadre : un seul tracé, `columns + 1` verticaux et `rows + 1` horizontaux. */
function linesPath({ box, columns, rows }: GridProposal): string {
  const width = (box.right - box.left) / columns
  const height = (box.bottom - box.top) / rows
  const verticals = Array.from({ length: columns + 1 }, (_, i) => `M${box.left + i * width} ${box.top}V${box.bottom}`)
  const horizontals = Array.from({ length: rows + 1 }, (_, j) => `M${box.left} ${box.top + j * height}H${box.right}`)
  return [...verticals, ...horizontals].join('')
}

/**
 * La grille repérée, par-dessus la page du PDF et dans son repère (fractions de la page : 0–1). Les
 * traits gardent la même épaisseur à l'écran quel que soit le zoom ; seules les poignées reçoivent le toucher.
 */
/** Les cases colorées, une par une : leur couleur vient de la palette fermée du domaine. */
function MarkCells({ grid, marks }: { grid: GridProposal; marks: GridMarks }) {
  return Object.entries(marks).map(([key, color]) => {
    const [row = 0, column = 0] = key.split(',').map(Number)
    const { top, bottom } = rowBand(grid, row)
    const { left, right } = columnBand(grid, column)
    return <rect key={key} className="grid-mark" data-cell={key} fill={color} x={left} y={top} width={right - left} height={bottom - top} />
  })
}

/** Le nombre de cases de chaque suite de plus de 3, au milieu de la suite. */
function RunNumbers({ grid, marks }: { grid: GridProposal; marks: GridMarks }) {
  const { columns, rows } = grid
  const rowsWithMarks = Array.from({ length: rows }, (_, index) => index + 1).filter((row) =>
    Array.from({ length: columns }, (_, index) => markKey(row, index + 1)).some((key) => marks[key] !== undefined),
  )
  return rowsWithMarks.flatMap((row) =>
    markRuns({ columns, marks }, row).map((run) => {
      const { top, bottom } = rowBand(grid, row)
      const { left } = columnBand(grid, run.start + run.length - 1)
      const { right } = columnBand(grid, run.start)
      return (
        <span
          key={`${row},${run.start}`}
          className="grid-run"
          style={{ left: `${left * 100}%`, top: `${top * 100}%`, width: `${(right - left) * 100}%`, height: `${(bottom - top) * 100}%` }}
        >
          {run.length}
        </span>
      )
    }),
  )
}

/** Les numéros de rang (à gauche, 1 en bas) et de colonne (en haut, 1 à droite), à côté de la grille. */
function AxisNumbers({ grid }: { grid: GridProposal }) {
  const { box, columns, rows } = grid
  const rowNumbers = Array.from({ length: rows }, (_, index) => rows - index).filter((n) => labelled(n, rows))
  const columnNumbers = Array.from({ length: columns }, (_, index) => columns - index).filter((n) => labelled(n, columns))
  return (
    <>
      {rowNumbers.map((n) => {
        const { top, bottom } = rowBand(grid, n)
        return (
          <span key={`r${n}`} className="grid-row-number" style={{ right: `${(1 - box.left) * 100}%`, top: `${((top + bottom) / 2) * 100}%` }}>
            {n}
          </span>
        )
      })}
      {columnNumbers.map((n) => {
        const { left, right } = columnBand(grid, n)
        return (
          <span key={`c${n}`} className="grid-column-number" style={{ left: `${((left + right) / 2) * 100}%`, bottom: `${(1 - box.top) * 100}%` }}>
            {n}
          </span>
        )
      })}
    </>
  )
}

export function GridOverlay({ mode, row = 1, column = 1, onCorner, marks, showRuns = false, numbered = false, label, ...grid }: GridOverlayProps) {
  const { box } = grid
  const band = rowBand(grid, row)
  const columnX = (() => {
    const { left, right } = columnBand(grid, column)
    return (left + right) / 2
  })()
  return (
    <div className="grid-overlay" data-mode={mode}>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        {mode === 'track' ? (
          <>
            {marks && <MarkCells grid={grid} marks={marks} />}
            <rect className="grid-band" x={box.left} y={band.top} width={box.right - box.left} height={band.bottom - band.top} />
            <line className="grid-column" x1={columnX} x2={columnX} y1={box.top} y2={box.bottom} />
          </>
        ) : (
          <>
            <g className="grid-lines">
              <path d={linesPath(grid)} />
            </g>
            <rect className="grid-frame" x={box.left} y={box.top} width={box.right - box.left} height={box.bottom - box.top} />
          </>
        )}
      </svg>
      {mode === 'track' && showRuns && marks && <RunNumbers grid={grid} marks={marks} />}
      {mode === 'track' && numbered && <AxisNumbers grid={grid} />}
      {mode === 'other' && label && (
        <span className="grid-name" style={{ left: `${box.left * 100}%`, top: `${box.top * 100}%` }}>
          {label}
        </span>
      )}
      {mode === 'manual' && onCorner && (
        <>
          <Handle corner="topLeft" x={box.left} y={box.top} onCorner={onCorner} />
          <Handle corner="bottomRight" x={box.right} y={box.bottom} onCorner={onCorner} />
        </>
      )}
    </div>
  )
}
