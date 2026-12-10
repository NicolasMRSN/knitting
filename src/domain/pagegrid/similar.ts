import { columnBand, markKey, rowBand, type GridProposal } from './pagegrid'

/**
 * Reconnaissance des cases semblables (retour QA du 10 déc., ADR-0007) : on compare l'image du PDF case par case, sans
 * reconnaître de symbole. Une case choisie dit ce qui compte : un symbole sur fond clair (on compare le dessin) ou une case
 * pleine (on compare la couleur). Le résultat est une proposition, jamais un enregistrement silencieux.
 */

/** Une image RGBA, ligne par ligne (le format d'un canvas). */
export interface RgbaImage {
  readonly width: number
  readonly height: number
  readonly data: ArrayLike<number>
}

/** Ce qu'on retient d'une case : sa couleur moyenne et un dessin grossier (luminance 0–1, `PATTERN × PATTERN` blocs). */
export interface CellSignature {
  readonly color: readonly [number, number, number]
  readonly pattern: readonly number[]
}

/** Le dessin d'une case est lu en 6 × 6 blocs : assez fin pour distinguer ✕ de ·, assez gros pour un pixel de décalage. */
const PATTERN = 6
/** On ne lit que le cœur de la case : les filets du quadrillage ne comptent pas. */
const INSET = 0.15
/** Sous cet écart de luminance entre ses blocs, une case est « pleine » : sa couleur compte, pas son dessin. */
const FLAT_RANGE = 0.15

/** Tolérance de départ de la proposition (0 = identique, 1 = très large). */
export const DEFAULT_TOLERANCE = 0.4
/** Écart de luminance toléré entre deux dessins (le plus grand écart de bloc) : de 0,1 à 0,6 selon la tolérance. */
const PATTERN_BASE = 0.1
const PATTERN_SPAN = 0.5
/** Écart de couleur toléré entre deux cases pleines (distance RGB sur 0–1) : de 0,02 à 0,37 selon la tolérance. */
const COLOR_BASE = 0.02
const COLOR_SPAN = 0.35
const MAX_RGB_DISTANCE = Math.sqrt(3) * 255

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))
const luminance = (r: number, g: number, b: number): number => (0.299 * r + 0.587 * g + 0.114 * b) / 255

/** Signature d'une case : la zone en pixels (cœur de la case, dans l'image). */
function readCell(image: RgbaImage, left: number, top: number, right: number, bottom: number): CellSignature {
  const x0 = clamp(Math.floor(left), 0, image.width - 1)
  const y0 = clamp(Math.floor(top), 0, image.height - 1)
  const x1 = clamp(Math.max(Math.ceil(right), x0 + 1), x0 + 1, image.width)
  const y1 = clamp(Math.max(Math.ceil(bottom), y0 + 1), y0 + 1, image.height)
  const sums = new Float64Array(PATTERN * PATTERN)
  const counts = new Float64Array(PATTERN * PATTERN)
  const total = [0, 0, 0]
  for (let y = y0; y < y1; y++) {
    const blockY = Math.min(PATTERN - 1, Math.floor(((y - y0) / (y1 - y0)) * PATTERN))
    for (let x = x0; x < x1; x++) {
      const blockX = Math.min(PATTERN - 1, Math.floor(((x - x0) / (x1 - x0)) * PATTERN))
      const at = (y * image.width + x) * 4
      const [r, g, b] = [image.data[at] as number, image.data[at + 1] as number, image.data[at + 2] as number]
      const block = blockY * PATTERN + blockX
      sums[block] = (sums[block] as number) + luminance(r, g, b)
      counts[block] = (counts[block] as number) + 1
      total[0] = (total[0] as number) + r
      total[1] = (total[1] as number) + g
      total[2] = (total[2] as number) + b
    }
  }
  const pixels = (x1 - x0) * (y1 - y0)
  return {
    color: [Math.round((total[0] as number) / pixels), Math.round((total[1] as number) / pixels), Math.round((total[2] as number) / pixels)],
    pattern: Array.from(sums, (sum, block) => (counts[block] ? sum / (counts[block] as number) : 1)),
  }
}

/** La signature de chaque case de la grille (« rang,colonne » → signature), lue sur l'image de la page. */
export function cellSignatures(image: RgbaImage, grid: GridProposal): ReadonlyMap<string, CellSignature> {
  const signatures = new Map<string, CellSignature>()
  for (let row = 1; row <= grid.rows; row++) {
    const { top, bottom } = rowBand(grid, row)
    for (let column = 1; column <= grid.columns; column++) {
      const { left, right } = columnBand(grid, column)
      const insetX = (right - left) * INSET
      const insetY = (bottom - top) * INSET
      signatures.set(
        markKey(row, column),
        readCell(image, (left + insetX) * image.width, (top + insetY) * image.height, (right - insetX) * image.width, (bottom - insetY) * image.height),
      )
    }
  }
  return signatures
}

const isFlat = ({ pattern }: CellSignature): boolean => Math.max(...pattern) - Math.min(...pattern) < FLAT_RANGE

const patternGap = (a: CellSignature, b: CellSignature): number => Math.max(...a.pattern.map((value, block) => Math.abs(value - (b.pattern[block] as number))))

const colorGap = (a: CellSignature, b: CellSignature): number =>
  Math.hypot(a.color[0] - b.color[0], a.color[1] - b.color[1], a.color[2] - b.color[2]) / MAX_RGB_DISTANCE

export const compareCells = (a: string, b: string): number => {
  const [rowA = 0, columnA = 0] = a.split(',').map(Number)
  const [rowB = 0, columnB = 0] = b.split(',').map(Number)
  return rowA - rowB || columnA - columnB
}

/**
 * Les cases qui ressemblent à la case choisie : même dessin si elle porte un symbole, même couleur si elle est pleine
 * (une case vide est une case pleine, blanche). La case choisie y est toujours. Dans l'ordre : rang puis colonne.
 */
export function similarCells(signatures: ReadonlyMap<string, CellSignature>, picked: string, tolerance: number): string[] {
  const reference = signatures.get(picked)
  if (!reference) return []
  const amount = clamp(tolerance, 0, 1)
  const flat = isFlat(reference)
  const limit = flat ? COLOR_BASE + COLOR_SPAN * amount : PATTERN_BASE + PATTERN_SPAN * amount
  return [...signatures]
    .filter(([key, candidate]) => key === picked || (flat ? isFlat(candidate) && colorGap(reference, candidate) <= limit : patternGap(reference, candidate) <= limit))
    .map(([key]) => key)
    .sort(compareCells)
}
