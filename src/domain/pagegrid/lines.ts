import { clampCount, edgesOf, MAX_GRID_SIDE, type GridMarks, type GridProposal } from './pagegrid'

/**
 * Les lignes de séparation d'une grille, une à une (retour QA du 10 déc.) : on en déplace une, on coupe une case en deux,
 * on en fusionne deux. Une ligne est numérotée dans l'ordre de la page (de gauche à droite, de haut en bas), de 1 à N − 1 :
 * 0 et N sont les bords du cadre. Les cases colorées suivent (colonne 1 à droite, rang 1 en bas).
 */
export type Axis = 'column' | 'row'

/** Une case garde au moins ce quart de sa largeur ordinaire : une ligne ne se pose jamais sur sa voisine. */
const MIN_CELL_FRACTION = 0.25

type WithMarks = GridProposal & { readonly marks?: GridMarks }

const countOf = (grid: GridProposal, axis: Axis): number => (axis === 'column' ? grid.columns : grid.rows)
const cutsOf = (grid: GridProposal, axis: Axis): readonly number[] | undefined => (axis === 'column' ? grid.columnCuts : grid.rowCuts)
const spanOf = (grid: GridProposal, axis: Axis): { readonly start: number; readonly size: number } =>
  axis === 'column'
    ? { start: grid.box.left, size: grid.box.right - grid.box.left }
    : { start: grid.box.top, size: grid.box.bottom - grid.box.top }

/** Le nombre de lignes entre les cases d'un côté (les bords du cadre ne comptent pas). */
export const interiorLines = (grid: GridProposal, axis: Axis): number => countOf(grid, axis) - 1

/** Où est la ligne `line` (1 à N − 1), en fractions de la page : une abscisse pour les colonnes, une ordonnée pour les rangs. */
export function linePosition(grid: GridProposal, axis: Axis, line: number): number {
  const { start, size } = spanOf(grid, axis)
  return start + size * (edgesOf(countOf(grid, axis), cutsOf(grid, axis))[line] as number)
}

const isUniform = (edges: readonly number[]): boolean => edges.every((edge, index) => Math.abs(edge - index / (edges.length - 1)) < 1e-9)

/** Pose les bords d'un côté ; des bords réguliers ne laissent aucune ligne déplacée dans la grille. */
function withEdges<T extends GridProposal>(grid: T, axis: Axis, edges: readonly number[]): T {
  const key = axis === 'column' ? 'columnCuts' : 'rowCuts'
  const { [key]: dropped, ...rest } = grid
  void dropped
  return (isUniform(edges) ? rest : { ...rest, [key]: edges.slice(1, -1) }) as unknown as T
}

/** Déplace une ligne au point donné (fraction de la page), entre ses deux voisines. Les autres lignes ne bougent pas. */
export function moveLine<T extends GridProposal>(grid: T, axis: Axis, line: number, value: number): T {
  const count = countOf(grid, axis)
  if (!Number.isInteger(line) || line < 1 || line >= count) return grid
  const edges = edgesOf(count, cutsOf(grid, axis))
  const { start, size } = spanOf(grid, axis)
  const gap = MIN_CELL_FRACTION / count
  const t = Math.min((edges[line + 1] as number) - gap, Math.max((edges[line - 1] as number) + gap, (value - start) / size))
  return withEdges(grid, axis, edges.map((edge, index) => (index === line ? t : edge)))
}

/** Les cases colorées après avoir changé les cases d'un côté : `target` dit où va la case d'index `index` (ordre de la page). */
function remapMarks(marks: GridMarks, axis: Axis, from: number, to: number, target: (index: number) => readonly number[]): GridMarks {
  // Deux cases fusionnées sur la même place : celle qui vient en premier dans l'ordre de la page garde sa couleur.
  const kept = new Map<string, { readonly index: number; readonly color: string }>()
  for (const [key, color] of Object.entries(marks)) {
    const [row, column] = key.split(',').map(Number) as [number, number]
    const index = from - (axis === 'column' ? column : row)
    for (const moved of target(index)) {
      const place = to - moved
      const next = axis === 'column' ? `${row},${place}` : `${place},${column}`
      const current = kept.get(next)
      if (!current || index < current.index) kept.set(next, { index, color })
    }
  }
  return Object.fromEntries([...kept].map(([key, { color }]) => [key, color]))
}

/** Coupe en deux la case qui suit la ligne `line` (0 : la première case) : une colonne ou un rang de plus, au milieu de cette case. */
export function addLine<T extends WithMarks>(grid: T, axis: Axis, line: number): T {
  const count = countOf(grid, axis)
  if (!Number.isInteger(line) || line < 0 || line >= count || count >= MAX_GRID_SIDE) return grid
  const edges = edgesOf(count, cutsOf(grid, axis))
  const split = [...edges.slice(0, line + 1), ((edges[line] as number) + (edges[line + 1] as number)) / 2, ...edges.slice(line + 1)]
  const next = withEdges({ ...grid, [axis === 'column' ? 'columns' : 'rows']: clampCount(count + 1) }, axis, split) as T
  if (!grid.marks) return next
  const marks = remapMarks(grid.marks, axis, count, count + 1, (index) => (index < line ? [index] : index === line ? [line, line + 1] : [index + 1]))
  return { ...next, marks }
}

/** Retire la ligne `line` (1 à N − 1) : les deux cases qu'elle séparait n'en font plus qu'une. */
export function removeLine<T extends WithMarks>(grid: T, axis: Axis, line: number): T {
  const count = countOf(grid, axis)
  if (!Number.isInteger(line) || line < 1 || line >= count) return grid
  const edges = edgesOf(count, cutsOf(grid, axis))
  const next = withEdges({ ...grid, [axis === 'column' ? 'columns' : 'rows']: count - 1 }, axis, edges.filter((_, index) => index !== line)) as T
  if (!grid.marks) return next
  const marks = remapMarks(grid.marks, axis, count, count - 1, (index) => (index < line ? [index] : [index - 1]))
  return { ...next, marks }
}
