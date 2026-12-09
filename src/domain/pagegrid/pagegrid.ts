import { runs, type Run } from '../charts'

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

/** Cases colorées à la main : « rang,colonne » (rang 1 en bas, colonne 1 à droite) → une couleur de la palette. */
export type GridMarks = Readonly<Record<string, string>>

export interface PageGrid extends GridProposal {
  readonly id: string
  readonly name: string
  readonly documentId: string
  /** Page du PDF, à partir de 1. */
  readonly page: number
  /** Rang du projet qui est le rang 1 du diagramme : la grille suivie repart de là, puis se répète. */
  readonly startRow: number
  readonly marks?: GridMarks
}

/** Palette fermée des cases colorées : une valeur affichée telle quelle en CSS ne peut venir que d'ici. */
export const MARK_COLORS = ['#d9663f', '#2f5d62', '#7846a0', '#f2b705', '#3a78c2'] as const
export const MARK_COLOR_NAMES: Readonly<Record<string, string>> = {
  '#d9663f': 'Orange',
  '#2f5d62': 'Vert sapin',
  '#7846a0': 'Violet',
  '#f2b705': 'Jaune',
  '#3a78c2': 'Bleu',
}
const DEFAULT_GRID_NAME = 'Grille'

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

/** Le nom proposé pour une nouvelle grille : « Grille N », au premier numéro libre. */
export function nextGridName(existing: readonly { readonly name: string }[]): string {
  const taken = new Set(existing.map((grid) => grid.name))
  let number = 1
  while (taken.has(`${DEFAULT_GRID_NAME} ${number}`)) number++
  return `${DEFAULT_GRID_NAME} ${number}`
}

export const markKey = (row: number, column: number): string => `${row},${column}`

const isMarkColor = (value: string): boolean => (MARK_COLORS as readonly string[]).includes(value)

/** Une case « rang,colonne » de la grille et une couleur de la palette ; sinon la grille n'est pas lisible. */
function marksFit(marks: GridMarks, columns: number, rows: number): boolean {
  return Object.entries(marks).every(([key, color]) => {
    const match = /^(\d+),(\d+)$/.exec(key)
    if (!match || !isMarkColor(color)) return false
    const row = Number(match[1])
    const column = Number(match[2])
    return row >= 1 && row <= rows && column >= 1 && column <= columns
  })
}

export function createPageGrid(params: {
  id: string
  name: string
  documentId: string
  page: number
  box: GridBox
  columns: number
  rows: number
  startRow?: number | undefined
  marks?: GridMarks | undefined
}): PageGrid {
  const { id, name, documentId, page, box, columns, rows, startRow = 1, marks } = params
  if (id === '') throw new RangeError('Une grille a besoin d’un identifiant')
  if (documentId === '') throw new RangeError('Une grille a besoin d’un PDF')
  if (!Number.isInteger(page) || page < 1) throw new RangeError('page doit être un entier ≥ 1')
  if (!isCount(columns) || !isCount(rows)) throw new RangeError(`colonnes et rangs : des entiers de 1 à ${MAX_GRID_SIDE}`)
  if (!Number.isInteger(startRow) || startRow < 1) throw new RangeError('startRow doit être un entier ≥ 1')
  const inside = [box.left, box.top, box.right, box.bottom].every(inUnit)
  if (!inside || box.right - box.left < MIN_BOX_SIDE || box.bottom - box.top < MIN_BOX_SIDE) {
    throw new RangeError('Le cadre de la grille doit tenir dans la page')
  }
  if (marks && !marksFit(marks, columns, rows)) throw new RangeError('Une case colorée sort de la grille ou a une couleur inconnue')
  return {
    id,
    name: name.trim() || DEFAULT_GRID_NAME,
    documentId,
    page,
    box,
    columns,
    rows,
    startRow,
    ...(marks && Object.keys(marks).length > 0 ? { marks } : {}),
  }
}

/**
 * Rang de la grille (1 en bas) où l'on est : le diagramme se répète, le rang suivi continue au-delà.
 * Il part du rang où l'on a choisi de suivre la grille (`startRow`) et reste dans la grille si l'on recule avant.
 */
export const gridRow = (grid: Pick<PageGrid, 'rows' | 'startRow'>, trackerRow: number): number =>
  ((((trackerRow - grid.startRow) % grid.rows) + grid.rows) % grid.rows) + 1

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

/** Ramène une valeur (fraction de la page) sur le filet le plus proche, s'il est à moins de `tolerance` ; sinon la laisse libre. */
export function snapToLines(value: number, lines: readonly number[], tolerance: number): number {
  let best = value
  let bestGap = tolerance
  for (const line of lines) {
    const gap = Math.abs(line - value)
    if (gap <= bestGap) {
      best = line
      bestGap = gap
    }
  }
  return best
}

/** La colonne sous une abscisse de la page (fractions 0–1) ; hors du cadre, la colonne du bord le plus proche. */
export function columnAtX(grid: GridProposal, x: number): number {
  const { box, columns } = grid
  const column = Math.floor((box.right - x) / ((box.right - box.left) / columns)) + 1
  return clamp(column, 1, columns)
}

/** La case sous un point de la page (fractions 0–1) ; `null` hors du cadre. Rang 1 en bas, colonne 1 à droite. */
export function cellAt(grid: GridProposal, x: number, y: number): { readonly row: number; readonly column: number } | null {
  const { box, columns, rows } = grid
  if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) return null
  const column = Math.floor((box.right - x) / ((box.right - box.left) / columns)) + 1
  const row = Math.floor((box.bottom - y) / ((box.bottom - box.top) / rows)) + 1
  return { row: Math.min(rows, row), column: Math.min(columns, column) }
}

/** Colore une case ; la retoucher avec la même couleur l'enlève, une autre couleur la remplace. */
export function toggleMark(marks: GridMarks | undefined, row: number, column: number, color: string): GridMarks {
  const key = markKey(row, column)
  const { [key]: previous, ...others } = marks ?? {}
  return previous === color ? others : { ...others, [key]: color }
}

/** Efface toutes les cases colorées, ou seulement celles d'une couleur. */
export function clearMarks(marks: GridMarks | undefined, color?: string): GridMarks {
  if (color === undefined) return {}
  return Object.fromEntries(Object.entries(marks ?? {}).filter(([, value]) => value !== color))
}

/** Oublie les cases qui sortent de la grille quand elle perd des colonnes ou des rangs. */
export function pruneMarks(marks: GridMarks | undefined, columns: number, rows: number): GridMarks {
  return Object.fromEntries(Object.entries(marks ?? {}).filter(([key]) => marksFit({ [key]: MARK_COLORS[0] }, columns, rows)))
}

/** Un rang de la grille : la couleur de chaque colonne (la colonne 1 d'abord), `null` pour une case vide. */
export function markedRow(grid: Pick<PageGrid, 'columns' | 'marks'>, row: number): (string | null)[] {
  return Array.from({ length: grid.columns }, (_, index) => grid.marks?.[markKey(row, index + 1)] ?? null)
}

/** Les suites de plus de 3 cases de même couleur côte à côte sur un rang (ADR-0009). */
export function markRuns(grid: Pick<PageGrid, 'columns' | 'marks'>, row: number): Run[] {
  return runs(markedRow(grid, row))
}

/** Marge autour du cadre quand on ne montre que la grille : de quoi numéroter les rangs et les colonnes, en fractions de la page. */
export const GRID_MARGIN = 0.03

/** Une zone de la page, en fractions (0–1) : la même forme qu'une capture. */
export interface GridRegion {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** La zone de page à montrer pour une grille : son cadre et une marge, sans sortir de la page. */
export function gridRegion(box: GridBox, margin = GRID_MARGIN): GridRegion {
  const left = clamp(box.left - margin, 0, 1)
  const top = clamp(box.top - margin, 0, 1)
  const right = clamp(box.right + margin, 0, 1)
  const bottom = clamp(box.bottom + margin, 0, 1)
  return { x: left, y: top, w: right - left, h: bottom - top }
}

/** La grille dans le repère d'une zone de la page (fractions de la zone) : ce que dessine un calque posé sur cette zone. */
export function inRegion(grid: GridProposal, region: GridRegion): GridProposal {
  const { box } = grid
  return {
    ...grid,
    box: {
      left: (box.left - region.x) / region.w,
      top: (box.top - region.y) / region.h,
      right: (box.right - region.x) / region.w,
      bottom: (box.bottom - region.y) / region.h,
    },
  }
}
