/**
 * Grille d'un diagramme repérée sur une page de PDF (ADR-0007) : un cadre en fractions de la page
 * (0–1, comme les captures et les gribouillis, ADR-0003), un nombre de colonnes et de rangs. Le PDF
 * reste l'image de la grille ; on n'en reconnaît pas les symboles. Rang 1 en bas, colonne 1 à droite.
 */
export interface GridBox {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** Ce que la détection ou le calibrage manuel propose, avant d'être rattaché à un PDF. */
export interface GridProposal {
  readonly box: GridBox
  readonly columns: number
  readonly rows: number
}

export interface PageGrid extends GridProposal {
  readonly documentId: string
  /** Page du PDF, à partir de 1. */
  readonly page: number
}

/** Plus de colonnes ou de rangs qu'aucun diagramme n'en a : au-delà, une erreur de calibrage. */
export const MAX_GRID_SIDE = 200
/** Le cadre ne devient jamais un point : de quoi attraper ses poignées. */
export const MIN_BOX_SIDE = 0.05

/** Cadre de départ du calibrage manuel quand rien n'a été détecté : au milieu de la page. */
export const DEFAULT_PROPOSAL: GridProposal = { box: { left: 0.1, top: 0.25, right: 0.9, bottom: 0.65 }, columns: 10, rows: 8 }

export type Corner = 'topLeft' | 'bottomRight'

const inUnit = (value: number): boolean => value >= 0 && value <= 1
const isCount = (value: number): boolean => Number.isInteger(value) && value >= 1 && value <= MAX_GRID_SIDE

export function clampCount(value: number): number {
  return Math.min(MAX_GRID_SIDE, Math.max(1, Math.round(value)))
}

export function createPageGrid(params: { documentId: string; page: number; box: GridBox; columns: number; rows: number }): PageGrid {
  const { documentId, page, box, columns, rows } = params
  if (documentId === '') throw new RangeError('Une grille a besoin d’un PDF')
  if (!Number.isInteger(page) || page < 1) throw new RangeError('page doit être un entier ≥ 1')
  if (!isCount(columns) || !isCount(rows)) throw new RangeError(`colonnes et rangs : des entiers de 1 à ${MAX_GRID_SIDE}`)
  const inside = [box.left, box.top, box.right, box.bottom].every(inUnit)
  if (!inside || box.right - box.left < MIN_BOX_SIDE || box.bottom - box.top < MIN_BOX_SIDE) {
    throw new RangeError('Le cadre de la grille doit tenir dans la page')
  }
  return { documentId, page, box, columns, rows }
}

/** Rang de la grille (1 en bas) où l'on est : le patron répète le diagramme, le rang suivi continue au-delà. */
export const diagramRow = (grid: GridProposal, trackerRow: number): number => ((trackerRow - 1) % grid.rows) + 1

/** Bande d'un rang de la grille, en fractions de la page. */
export function rowBand(grid: GridProposal, row: number): { readonly top: number; readonly bottom: number } {
  const height = (grid.box.bottom - grid.box.top) / grid.rows
  return { top: grid.box.bottom - row * height, bottom: grid.box.bottom - (row - 1) * height }
}

/** Bande d'une colonne de la grille (la colonne 1 est à droite), en fractions de la page. */
export function columnBand(grid: GridProposal, column: number): { readonly left: number; readonly right: number } {
  const width = (grid.box.right - grid.box.left) / grid.columns
  return { left: grid.box.right - column * width, right: grid.box.right - (column - 1) * width }
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/** Déplace un coin du cadre au point donné, sans sortir de la page ni passer sous la taille minimale. */
export function moveCorner(box: GridBox, corner: Corner, x: number, y: number): GridBox {
  if (corner === 'topLeft') {
    return { ...box, left: clamp(x, 0, box.right - MIN_BOX_SIDE), top: clamp(y, 0, box.bottom - MIN_BOX_SIDE) }
  }
  return { ...box, right: clamp(x, box.left + MIN_BOX_SIDE, 1), bottom: clamp(y, box.top + MIN_BOX_SIDE, 1) }
}
