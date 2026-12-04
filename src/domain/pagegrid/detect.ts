import type { GridProposal } from './pagegrid'

/** Une page rendue en niveaux de gris (0 = noir, 255 = blanc), ligne par ligne. */
export interface GrayImage {
  readonly width: number
  readonly height: number
  readonly gray: ArrayLike<number>
}

/** Sous ce niveau, un pixel compte comme de l'encre : les filets fins et anti-crénelés sont gris, pas noirs. */
const INK_BELOW = 200
/** Un filet traverse au moins cette part de la largeur (ou de la hauteur) de la page : le texte et les symboles sont plus courts. */
const MIN_LINE_FRACTION = 0.15
/** Écart toléré entre deux pas de la grille, en part du pas. */
const SPACING_TOLERANCE = 0.25
/** Trois filets font deux cellules : en dessous, ce n'est pas une grille. */
const MIN_LINES = 3

/** Pour chaque ligne (ou colonne) `i`, la plus longue suite de pixels d'encre. */
function longestRuns(count: number, length: number, gray: (i: number, j: number) => number): number[] {
  return Array.from({ length: count }, (_, i) => {
    let best = 0
    let run = 0
    for (let j = 0; j < length; j++) {
      run = gray(i, j) < INK_BELOW ? run + 1 : 0
      if (run > best) best = run
    }
    return best
  })
}

/** Les filets : chaque groupe de lignes voisines assez longues devient une position (son milieu). */
function linePositions(runs: readonly number[], minRun: number): number[] {
  const positions: number[] = []
  let start = -1
  // Un 0 final referme le filet qui toucherait le bord de l'image.
  for (const [index, run] of [...runs, 0].entries()) {
    if (run >= minRun && start < 0) start = index
    if (run < minRun && start >= 0) {
      positions.push((start + index - 1) / 2)
      start = -1
    }
  }
  return positions
}

/** La plus longue suite de filets au pas régulier ; la première en cas d'égalité. Écarte les traits isolés. */
function regularChain(positions: readonly number[]): number[] {
  const gaps = positions.slice(1).map((position, index) => position - (positions[index] as number))
  let best: number[] = []
  for (const [start, step] of gaps.entries()) {
    let end = start
    while (end + 1 < gaps.length && Math.abs((gaps[end + 1] as number) - step) <= SPACING_TOLERANCE * step) end++
    if (end + 2 - start > best.length) best = positions.slice(start, end + 2)
  }
  return best
}

/**
 * Propose le cadre, les colonnes et les rangs d'une grille de diagramme : les filets horizontaux et
 * verticaux au pas régulier. Une proposition, jamais une certitude (ADR-0007) : à valider ou corriger.
 */
export function detectGrid({ width, height, gray }: GrayImage): GridProposal | null {
  const at = (x: number, y: number) => gray[y * width + x] as number
  const horizontal = regularChain(linePositions(longestRuns(height, width, (y, x) => at(x, y)), MIN_LINE_FRACTION * width))
  const vertical = regularChain(linePositions(longestRuns(width, height, (x, y) => at(x, y)), MIN_LINE_FRACTION * height))
  if (horizontal.length < MIN_LINES || vertical.length < MIN_LINES) return null
  // Une position est l'indice d'un pixel : son centre est une demi-case plus loin.
  const edge = (positions: readonly number[], size: number, last: boolean) =>
    ((last ? (positions[positions.length - 1] as number) : (positions[0] as number)) + 0.5) / size
  return {
    box: {
      left: edge(vertical, width, false),
      top: edge(horizontal, height, false),
      right: edge(vertical, width, true),
      bottom: edge(horizontal, height, true),
    },
    columns: vertical.length - 1,
    rows: horizontal.length - 1,
  }
}
