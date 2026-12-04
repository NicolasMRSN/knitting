import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { columnBand, rowBand, type Corner, type GridProposal } from '../../domain/pagegrid'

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
  /** `proposal` : à valider ; `manual` : à régler (poignées) ; `track` : rang surligné et colonne marquée. */
  readonly mode: 'proposal' | 'manual' | 'track'
  /** Rang de la grille (1 en bas) et colonne (1 à droite) à marquer, en suivi. */
  readonly row?: number
  readonly column?: number
  readonly onCorner?: (corner: Corner, x: number, y: number) => void
}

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
export function GridOverlay({ mode, row = 1, column = 1, onCorner, ...grid }: GridOverlayProps) {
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
      {mode === 'manual' && onCorner && (
        <>
          <Handle corner="topLeft" x={box.left} y={box.top} onCorner={onCorner} />
          <Handle corner="bottomRight" x={box.right} y={box.bottom} onCorner={onCorner} />
        </>
      )}
    </div>
  )
}
