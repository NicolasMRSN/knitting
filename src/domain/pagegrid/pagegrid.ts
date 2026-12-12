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
  /**
   * Les lignes de séparation des colonnes quand elles ne sont pas à intervalles égaux (déplacées à la main ou prises sur
   * les filets du PDF) : `columns − 1` positions croissantes dans le cadre (0 = bord gauche, 1 = bord droit), de gauche à droite.
   * Absentes : colonnes régulières.
   */
  readonly columnCuts?: readonly number[]
  /** Idem pour les rangs, de haut en bas (0 = bord haut, 1 = bord bas). */
  readonly rowCuts?: readonly number[]
}

/** Les lignes d'une grille ne sont lisibles que si elles sont `count − 1`, croissantes et strictement à l'intérieur du cadre. */
const cutsFit = (cuts: readonly number[], count: number): boolean =>
  cuts.length === count - 1 && cuts.every((cut, index) => cut > 0 && cut < 1 && (index === 0 || cut > (cuts[index - 1] as number)))

/** Cases colorées à la main : « rang,colonne » (rang 1 en bas, colonne 1 à droite) → une couleur de la palette. */
export type GridMarks = Readonly<Record<string, string>>

export interface PageGrid extends GridProposal {
  readonly id: string
  readonly name: string
  readonly documentId: string
  /** Page du PDF, à partir de 1. */
  readonly page: number
  /** Rangs tricotés sur cette grille : le diagramme se répète, ce total continue de monter. */
  readonly done: number
  /** Grilles tricotées sur les mêmes rangs : elles portent le même `link` et avancent ensemble. */
  readonly link?: string
  readonly marks?: GridMarks
}

/** Les couleurs proposées d'emblée pour les cases ; on peut en choisir n'importe quelle autre (`parseMarkColor`). */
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

export type Corner = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight'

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

/** Une couleur gardée est un code « #rrggbb » en minuscules, rien d'autre : elle est affichée telle quelle en CSS et en SVG. */
const isMarkColor = (value: string): boolean => /^#[0-9a-f]{6}$/.test(value)

/** Un code saisi à la main (« #FF9EC4 », « ff9ec4 ») sous la forme gardée, ou `null` si ce n'en est pas un. */
export function parseMarkColor(input: string): string | null {
  const color = `#${input.trim().replace(/^#/, '').toLowerCase()}`
  return isMarkColor(color) ? color : null
}

/** Les couleurs hors palette qui servent sur la grille, et celle en cours : on les repropose à côté des autres. */
export function customMarkColors(marks: GridMarks | undefined, current: string): string[] {
  const used = [...Object.values(marks ?? {}), current]
  return [...new Set(used)].filter((color) => !(MARK_COLORS as readonly string[]).includes(color))
}

/** Une case « rang,colonne » de la grille et un code couleur ; sinon la grille n'est pas lisible. */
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
  done?: number | undefined
  link?: string | undefined
  marks?: GridMarks | undefined
  columnCuts?: readonly number[] | undefined
  rowCuts?: readonly number[] | undefined
}): PageGrid {
  const { id, name, documentId, page, box, columns, rows, done = 0, link, marks, columnCuts, rowCuts } = params
  if (id === '') throw new RangeError('Une grille a besoin d’un identifiant')
  if (documentId === '') throw new RangeError('Une grille a besoin d’un PDF')
  if (!Number.isInteger(page) || page < 1) throw new RangeError('page doit être un entier ≥ 1')
  if (!isCount(columns) || !isCount(rows)) throw new RangeError(`colonnes et rangs : des entiers de 1 à ${MAX_GRID_SIDE}`)
  if (!Number.isInteger(done) || done < 0) throw new RangeError('Les rangs tricotés : un entier ≥ 0')
  const inside = [box.left, box.top, box.right, box.bottom].every(inUnit)
  if (!inside || box.right - box.left < MIN_BOX_SIDE || box.bottom - box.top < MIN_BOX_SIDE) {
    throw new RangeError('Le cadre de la grille doit tenir dans la page')
  }
  if (marks && !marksFit(marks, columns, rows)) throw new RangeError('Une case colorée sort de la grille ou a une couleur inconnue')
  if (columnCuts && !cutsFit(columnCuts, columns)) throw new RangeError('Les lignes des colonnes ne tiennent pas dans le cadre')
  if (rowCuts && !cutsFit(rowCuts, rows)) throw new RangeError('Les lignes des rangs ne tiennent pas dans le cadre')
  return {
    id,
    name: name.trim() || DEFAULT_GRID_NAME,
    documentId,
    page,
    box,
    columns,
    rows,
    done,
    ...(link === undefined ? {} : { link }),
    ...(columnCuts ? { columnCuts: [...columnCuts] } : {}),
    ...(rowCuts ? { rowCuts: [...rowCuts] } : {}),
    ...(marks && Object.keys(marks).length > 0 ? { marks } : {}),
  }
}

/** Rang de la grille (1 en bas) à tricoter : après les rangs déjà faits, le diagramme recommençant quand il est fini. */
export const gridRow = (grid: Pick<PageGrid, 'rows' | 'done'>): number => (grid.done % grid.rows) + 1

/** Bande d'un rang de la grille, en fractions de la page. */
export function rowBand(grid: GridProposal, row: number): { readonly top: number; readonly bottom: number } {
  if (grid.rowCuts) {
    const edges = edgesOf(grid.rows, grid.rowCuts)
    const height = grid.box.bottom - grid.box.top
    const index = grid.rows - row
    return { top: grid.box.top + height * (edges[index] as number), bottom: grid.box.top + height * (edges[index + 1] as number) }
  }
  const height = (grid.box.bottom - grid.box.top) / grid.rows
  return { top: grid.box.bottom - row * height, bottom: grid.box.bottom - (row - 1) * height }
}

/** Bande d'une colonne de la grille (la colonne 1 est à droite), en fractions de la page. */
export function columnBand(grid: GridProposal, column: number): { readonly left: number; readonly right: number } {
  if (grid.columnCuts) {
    const edges = edgesOf(grid.columns, grid.columnCuts)
    const width = grid.box.right - grid.box.left
    const index = grid.columns - column
    return { left: grid.box.left + width * (edges[index] as number), right: grid.box.left + width * (edges[index + 1] as number) }
  }
  const width = (grid.box.right - grid.box.left) / grid.columns
  return { left: grid.box.right - column * width, right: grid.box.right - (column - 1) * width }
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/** Les bords des cases d'un côté, dans le cadre (0 → 1) : les lignes déplacées si elles y sont, sinon à intervalles égaux. */
export function edgesOf(count: number, cuts?: readonly number[]): number[] {
  return [0, ...(cuts ?? Array.from({ length: count - 1 }, (_, index) => (index + 1) / count)), 1]
}

/** Index (à partir de 0, dans l'ordre de la page) de la case qui contient `t` (0–1 dans le cadre). */
function cellIndexAt(edges: readonly number[], t: number): number {
  const count = edges.length - 1
  let index = 0
  while (index < count - 1 && t >= (edges[index + 1] as number)) index++
  return index
}

/** Déplace un coin du cadre au point donné, sans sortir de la page ni passer sous la taille minimale. */
export function moveCorner(box: GridBox, corner: Corner, x: number, y: number): GridBox {
  const left = clamp(x, 0, box.right - MIN_BOX_SIDE)
  const top = clamp(y, 0, box.bottom - MIN_BOX_SIDE)
  const right = clamp(x, box.left + MIN_BOX_SIDE, 1)
  const bottom = clamp(y, box.top + MIN_BOX_SIDE, 1)
  switch (corner) {
    case 'topLeft':
      return { ...box, left, top }
    case 'topRight':
      return { ...box, right, top }
    case 'bottomLeft':
      return { ...box, left, bottom }
    case 'bottomRight':
      return { ...box, right, bottom }
  }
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
  if (grid.columnCuts) return columns - cellIndexAt(edgesOf(columns, grid.columnCuts), (x - box.left) / (box.right - box.left))
  const column = Math.floor((box.right - x) / ((box.right - box.left) / columns)) + 1
  return clamp(column, 1, columns)
}

/**
 * Le trait de colonne se pose librement : on en retient la colonne sous le trait et sa place dans la case
 * (0 = bord gauche, 1 = bord droit). `x` est en fraction de la page ; hors de la grille, on reste au bord.
 */
export function cursorAt(grid: GridProposal, x: number): { readonly column: number; readonly offset: number } {
  const inside = clamp(x, grid.box.left, grid.box.right)
  const column = columnAtX(grid, inside)
  const { left, right } = columnBand(grid, column)
  return { column, offset: clamp((inside - left) / (right - left), 0, 1) }
}

/** Où tracer le trait, en fraction de la page. */
export function cursorX(grid: GridProposal, column: number, offset: number): number {
  const { left, right } = columnBand(grid, column)
  return left + (right - left) * offset
}

/** La case sous un point de la page (fractions 0–1) ; `null` hors du cadre. Rang 1 en bas, colonne 1 à droite. */
export function cellAt(grid: GridProposal, x: number, y: number): { readonly row: number; readonly column: number } | null {
  const { box, columns, rows } = grid
  if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) return null
  if (grid.columnCuts || grid.rowCuts) {
    const across = cellIndexAt(edgesOf(columns, grid.columnCuts), (x - box.left) / (box.right - box.left))
    const down = cellIndexAt(edgesOf(rows, grid.rowCuts), (y - box.top) / (box.bottom - box.top))
    return { row: rows - down, column: columns - across }
  }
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

/** Colore d'un coup les cases données (« rang,colonne »), quelle que soit leur couleur d'avant ; les autres cases ne changent pas. */
export function paintMarks(marks: GridMarks | undefined, cells: readonly string[], color: string): GridMarks {
  return { ...marks, ...Object.fromEntries(cells.map((cell) => [cell, color])) }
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
