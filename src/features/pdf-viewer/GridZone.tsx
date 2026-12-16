import { lastStroke } from '../../domain/documents'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cellAt, columnBand, cursorAt, gridRegion, gridRow, inRegion, rowBand, type PageGrid } from '../../domain/pagegrid'
import type { MarkerColors, RowMarkerMode } from '../../domain/projects'
import { GridOverlay, type CellProposal } from './GridOverlay'
import { PageView, type PageViewHandle } from './PageView'
import { DEFAULT_INK, InkBar, type InkSettings } from './InkBar'
import type { PdfDocumentHandle } from './pdfEngine'
import type { PatternInk } from './useStrokes'

const NO_STROKES: PatternInk['strokes'] = []

interface GridZoneProps {
  readonly handle: PdfDocumentHandle
  /** La grille suivie : sa zone de la page du PDF est montrée à la place de la page entière. */
  readonly grid: PageGrid
  /** Colonne marquée. Le rang surligné, lui, est la place propre à la grille (`grid.done`). */
  readonly stitch: number
  /** Place du trait dans sa colonne (0 à 1) ; marqueur de rang et couleurs choisis. */
  readonly offset?: number | undefined
  /** Marqueur de colonne masqué : ni trait ni poignée, et toucher la grille ne la déplace pas. */
  readonly columnHidden?: boolean
  readonly rowMode?: RowMarkerMode
  readonly colors?: MarkerColors
  /** Les suites de plus de 3 cases colorées portent leur nombre. */
  readonly showRuns: boolean
  readonly onStitch: (stitch: number, offset?: number) => void
  /** Les gribouillis de cette fenêtre (ceux de la fenêtre seulement : l'aperçu du bas a les siens) ; sans eux, pas de crayon. */
  readonly ink?: PatternInk
  /** Présent en coloriage : toucher une case la colore (au lieu de déplacer la colonne). */
  readonly onCell?: (row: number, column: number) => void
  /** Cases proposées par la reconnaissance des cases semblables, dans la couleur choisie, en attendant d'être validées. */
  readonly proposal?: CellProposal
  /** Opacité des cases de chaque couleur, en pourcentage. */
  readonly markOpacity?: Readonly<Record<string, number>> | undefined
}

/**
 * Le conteneur de grille, comme celui de la grille d'exemple (CLAUDE.md règle 9) : la zone du PDF où se
 * trouve la grille suivie, dans un conteneur zoomable, avec le rang surligné, la colonne marquée et les
 * cases colorées. Toucher une case place la colonne dessus ; les flèches ▶ ◀ sont dans la rangée de rang, juste dessous.
 */
export function GridZone({ handle, grid, stitch, offset, columnHidden = false, rowMode, colors, showRuns, onStitch, onCell, ink, proposal, markOpacity }: GridZoneProps) {
  const { box, marks } = grid
  // Même identité tant que le cadre ne bouge pas : la page n'est pas redessinée à chaque rang.
  const region = useMemo(() => gridRegion(box), [box])
  const local = inRegion(grid, region)
  const viewRef = useRef<PageViewHandle>(null)
  const [drawing, setDrawing] = useState(false)
  const [inkSettings, setInkSettings] = useState<InkSettings>(DEFAULT_INK)
  // Avec la main, on ne dessine pas : un doigt déplace la page.
  const { tool } = inkSettings
  const inkInUse = drawing && tool !== 'hand' ? { ...inkSettings, tool } : null
  const strokes = ink?.strokes ?? NO_STROKES

  // Zoomé, le trait de la colonne (et le rang) ne doivent jamais sortir de l'écran : la vue les suit quand ils bougent.
  const shownRow = gridRow(grid)
  const column = columnBand(grid, stitch)
  const band = rowBand(grid, shownRow)
  const targetX = columnHidden ? undefined : (column.left + column.right) / 2
  const targetY = (band.top + band.bottom) / 2
  useEffect(() => {
    viewRef.current?.reveal({ x: targetX, y: targetY })
  }, [targetX, targetY])

  const addStroke = (points: readonly { x: number; y: number }[]) => {
    if (!ink || inkSettings.tool === 'eraser' || inkSettings.tool === 'hand') return
    void ink.add({ page: grid.page, kind: inkSettings.tool, size: inkSettings.size, color: inkSettings.color, points })
  }

  const handleTap = (point: { x: number; y: number }) => {
    const cell = cellAt(grid, point.x, point.y)
    if (!cell) return
    if (onCell) return onCell(cell.row, cell.column)
    if (columnHidden) return
    const place = cursorAt(grid, point.x)
    onStitch(place.column, place.offset)
  }

  return (
    <section
      className="grid-zone"
      aria-label={`${onCell ? 'Grille à colorier' : 'Grille suivie'} : ${grid.name}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && drawing) setDrawing(false)
      }}
    >
      <div className="grid-zone-view">
        <PageView
          key={`${grid.id}:${grid.page}`}
          ref={viewRef}
          handle={handle}
          page={grid.page}
          region={region}
          start="all"
          label={`${grid.name}, page ${grid.page}`}
          strokes={strokes}
          ink={inkInUse}
          onStroke={addStroke}
          onErase={(id) => void ink?.remove(id)}
          {...(drawing ? {} : { onTap: handleTap })}
          overlay={
            onCell ? (
              <GridOverlay {...local} mode="paint" marks={marks} markOpacity={markOpacity}showRuns={showRuns} numbered {...(proposal ? { proposal } : {})} />
            ) : (
              <GridOverlay
                {...local}
                mode="track"
                row={shownRow}
                column={stitch}
                columnHidden={columnHidden}
                marks={marks}
                markOpacity={markOpacity}
                showRuns={showRuns}
                numbered
                {...(offset === undefined ? {} : { offset })}
                {...(rowMode ? { rowMode } : {})}
                {...(colors ? { colors } : {})}
                {...(drawing ? {} : { onColumn: onStitch })}
              />
            )
          }
        />
        {ink && !drawing && !onCell && (
          <button type="button" className="grid-zone-draw" aria-label="Dessiner sur la grille" onClick={() => setDrawing(true)}>
            <span aria-hidden="true">✏️</span>
          </button>
        )}
      </div>
      {drawing && ink && (
        <InkBar
          settings={inkSettings}
          canUndo={lastStroke(strokes, grid.page) !== undefined}
          canClear={strokes.some((stroke) => stroke.page === grid.page)}
          onChange={setInkSettings}
          onUndo={() => void ink.undo(grid.page)}
          onClear={() => void ink.clearPage(grid.page)}
          onDone={() => setDrawing(false)}
        />
      )}
    </section>
  )
}
