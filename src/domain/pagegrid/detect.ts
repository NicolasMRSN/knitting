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
/** Un filet effacé (caché sous un aplat, trop pâle) : on le retrouve entre deux filets voisins, jamais plus d'un d'affilée. */
const MAX_MISSING_LINES = 1
/** Les filets réels ne suivent la grille régulière que s'ils s'en écartent de plus de cette part d'une case ; en dessous, c'est du bruit de pixels. */
const CUT_DEVIATION = 0.1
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

/** La suite de filets au pas régulier la plus riche en filets vus ; la première en cas d'égalité. Écarte les traits isolés. */
function regularChain(positions: readonly number[]): number[] {
  let best: { readonly lines: number[]; readonly seen: number } = { lines: [], seen: 0 }
  for (let start = 0; start + 1 < positions.length; start++) {
    let lines: number[] = [positions[start] as number]
    let seen = 1
    let step = (positions[start + 1] as number) - (positions[start] as number)
    for (let next = start + 1; next < positions.length; next++) {
      const position = positions[next] as number
      const gap = position - (lines[lines.length - 1] as number)
      const cells = Math.round(gap / step)
      if (cells < 1 || cells > MAX_MISSING_LINES + 1 || Math.abs(gap - cells * step) > SPACING_TOLERANCE * step) break
      const last = lines[lines.length - 1] as number
      const hidden = Array.from({ length: cells - 1 }, (_, index) => last + ((index + 1) * gap) / cells)
      lines = [...lines, ...hidden, position]
      seen++
      step = (position - (lines[0] as number)) / (lines.length - 1)
    }
    if (seen > best.seen) best = { lines, seen }
  }
  return best.lines
}

/**
 * Les lignes de séparation d'une suite de filets, dans le cadre (0 → 1), quand elles s'écartent d'une grille régulière :
 * le PDF fait foi. `undefined` quand une grille régulière suffit (l'écart tient au bruit de pixels).
 */
function cutsOf(chain: readonly number[]): number[] | undefined {
  const first = chain[0] as number
  const span = (chain[chain.length - 1] as number) - first
  const cells = chain.length - 1
  const edges = chain.map((position) => (position - first) / span)
  const irregular = edges.some((edge, index) => Math.abs(edge - index / cells) * cells > CUT_DEVIATION)
  return irregular ? edges.slice(1, -1) : undefined
}

/** Les filets trouvés sur la page, en fractions de la page (0–1) : on y aimante les coins du cadre. */
export interface PageLines {
  readonly vertical: readonly number[]
  readonly horizontal: readonly number[]
}

/** Ce que la page a donné : une proposition de grille (si les filets en font une) et tous les filets. */
export interface PageDetection {
  readonly proposal: GridProposal | null
  readonly lines: PageLines
}

/**
 * Analyse une page : les filets longs (horizontaux et verticaux) et, quand ils forment une grille au pas
 * régulier, le cadre, les colonnes et les rangs. Une proposition, jamais une certitude (ADR-0007) : à valider ou corriger.
 */
export function detectPage({ width, height, gray }: GrayImage): PageDetection {
  const at = (x: number, y: number) => gray[y * width + x] as number
  const horizontalLines = linePositions(longestRuns(height, width, (y, x) => at(x, y)), MIN_LINE_FRACTION * width)
  const verticalLines = linePositions(longestRuns(width, height, (x, y) => at(x, y)), MIN_LINE_FRACTION * height)
  // Une position est l'indice d'un pixel : son centre est une demi-case plus loin.
  const fraction = (position: number, size: number) => (position + 0.5) / size
  const lines: PageLines = {
    vertical: verticalLines.map((position) => fraction(position, width)),
    horizontal: horizontalLines.map((position) => fraction(position, height)),
  }
  const horizontal = regularChain(horizontalLines)
  const vertical = regularChain(verticalLines)
  if (horizontal.length < MIN_LINES || vertical.length < MIN_LINES) return { proposal: null, lines }
  const first = (positions: readonly number[], size: number) => fraction(positions[0] as number, size)
  const last = (positions: readonly number[], size: number) => fraction(positions[positions.length - 1] as number, size)
  const columnCuts = cutsOf(vertical)
  const rowCuts = cutsOf(horizontal)
  return {
    proposal: {
      box: { left: first(vertical, width), top: first(horizontal, height), right: last(vertical, width), bottom: last(horizontal, height) },
      columns: vertical.length - 1,
      rows: horizontal.length - 1,
      ...(columnCuts ? { columnCuts } : {}),
      ...(rowCuts ? { rowCuts } : {}),
    },
    lines,
  }
}

/** Propose le cadre, les colonnes et les rangs d'une grille de diagramme ; `null` quand les filets n'en font pas une. */
export function detectGrid(image: GrayImage): GridProposal | null {
  return detectPage(image).proposal
}
