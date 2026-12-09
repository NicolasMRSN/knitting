import { useMemo } from 'react'
import { cellAt, gridRegion, gridRow, inRegion, type PageGrid } from '../../domain/pagegrid'
import { ColumnBar } from './GridBar'
import { GridOverlay } from './GridOverlay'
import { PageView } from './PageView'
import type { PdfDocumentHandle } from './pdfEngine'

interface GridZoneProps {
  readonly handle: PdfDocumentHandle
  /** La grille suivie : sa zone de la page du PDF est montrée à la place de la page entière. */
  readonly grid: PageGrid
  /** Rang suivi du projet (le diagramme se répète) et colonne marquée. */
  readonly row: number
  readonly stitch: number
  /** Les suites de plus de 3 cases colorées portent leur nombre. */
  readonly showRuns: boolean
  readonly onStitch: (stitch: number) => void
  /** Présent en coloriage : toucher une case la colore (au lieu de déplacer la colonne). */
  readonly onCell?: (row: number, column: number) => void
}

/**
 * Le conteneur de grille, comme celui de la grille d'exemple (CLAUDE.md règle 9) : la zone du PDF où se
 * trouve la grille suivie, dans un conteneur zoomable, avec le rang surligné, la colonne marquée et les
 * cases colorées. La barre ▶ ◀ garde la colonne à portée ; toucher une case place la colonne dessus.
 */
export function GridZone({ handle, grid, row, stitch, showRuns, onStitch, onCell }: GridZoneProps) {
  const { box, columns, rows, marks } = grid
  // Même identité tant que le cadre ne bouge pas : la page n'est pas redessinée à chaque rang.
  const region = useMemo(() => gridRegion(box), [box])
  const local = inRegion({ box, columns, rows }, region)

  const handleTap = (point: { x: number; y: number }) => {
    const cell = cellAt({ box, columns, rows }, point.x, point.y)
    if (!cell) return
    if (onCell) onCell(cell.row, cell.column)
    else onStitch(cell.column)
  }

  return (
    <section className="grid-zone" aria-label={`Grille suivie : ${grid.name}`}>
      <div className="grid-zone-view">
        <PageView
          key={`${grid.id}:${grid.page}`}
          handle={handle}
          page={grid.page}
          region={region}
          start="all"
          label={`${grid.name}, page ${grid.page}`}
          onTap={handleTap}
          overlay={<GridOverlay {...local} mode="track" row={gridRow(grid, row)} column={stitch} marks={marks} showRuns={showRuns} numbered />}
        />
      </div>
      <ColumnBar tracking={{ column: stitch, columns, onColumn: onStitch }} />
    </section>
  )
}
