/**
 * Gribouillis : traits à main levée sur une page du PDF (entourer, souligner, noter une taille).
 * Comme les captures, ils sont une couche à part en coordonnées normalisées (0–1) de la page :
 * nets à tout zoom, et le PDF d'origine n'est jamais modifié (ADR-0003).
 * Logique pure : pas de DOM, pas de pdf.js, pas d'horloge cachée.
 */
import type { Point, Size, View } from '../charts'
import type { Region } from './clip'

export type InkKind = 'pen' | 'highlighter'
export type InkSize = 'fine' | 'medium' | 'thick'

/** Où le trait a été tracé : la fenêtre de la grille (en haut) ou l'aperçu de la page (les notes). Chacune garde ses traits. */
export type InkZone = 'zone' | 'notes'
export const INK_ZONES: readonly InkZone[] = ['zone', 'notes']

/** Point d'une page, en fractions de sa largeur et de sa hauteur (origine en haut à gauche). */
export type InkPoint = Point

export interface Stroke {
  readonly id: string
  readonly documentId: string
  readonly page: number
  readonly kind: InkKind
  readonly size: InkSize
  readonly color: string
  readonly points: readonly InkPoint[]
  /** Absente sur un trait d'avant les zones : il appartient aux notes. */
  readonly zone?: InkZone
  /** La grille du PDF sur laquelle il a été tracé (zone `'zone'`) : chaque grille garde ses traits. Absent : trait d'avant les grilles, ou tracé dans les notes. */
  readonly gridId?: string
  readonly createdAt: number
}

export const strokeZone = (stroke: Pick<Stroke, 'zone'>): InkZone => stroke.zone ?? 'notes'

/** Palette fermée : lisible sur un PDF clair, et rien à valider d'autre qu'une appartenance. */
export const INK_COLORS = ['#26222b', '#d3334f', '#2b6cb0', '#2f7d4f', '#f2b705'] as const

/** Épaisseur du trait en fraction de la largeur de la page (le surligneur est bien plus large). */
const WIDTHS: Record<InkKind, Record<InkSize, number>> = {
  pen: { fine: 0.002, medium: 0.004, thick: 0.008 },
  highlighter: { fine: 0.012, medium: 0.02, thick: 0.032 },
}

export const strokeWidth = (kind: InkKind, size: InkSize): number => WIDTHS[kind][size]

/** Un doigt produit des centaines de points par seconde : en dessous de cet écart, on n'en garde qu'un. */
const MIN_POINT_GAP = 0.0005
export const MAX_STROKE_POINTS = 2000

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

const gap = (a: InkPoint, b: InkPoint): number => Math.hypot(a.x - b.x, a.y - b.y)

function thin(first: InkPoint, rest: readonly InkPoint[]): InkPoint[] {
  const kept: InkPoint[] = [first]
  let previous = first
  for (const point of rest.slice(0, -1)) {
    if (gap(point, previous) >= MIN_POINT_GAP) {
      kept.push(point)
      previous = point
    }
  }
  const last = rest.at(-1)
  if (!last) return kept
  // Le dernier point est toujours conservé : il remplace l'avant-dernier s'il est tout proche.
  if (gap(last, previous) >= MIN_POINT_GAP) kept.push(last)
  else if (kept.length > 1) kept[kept.length - 1] = last
  return kept
}

function capped(points: InkPoint[]): InkPoint[] {
  if (points.length <= MAX_STROKE_POINTS) return points
  const step = Math.ceil(points.length / (MAX_STROKE_POINTS - 1))
  // Le dernier point reste toujours : c'est là que le doigt s'est levé.
  const sampled = points.filter((_, index) => index % step === 0 || index === points.length - 1)
  return sampled
}

export function createStroke(params: {
  id: string
  documentId: string
  page: number
  kind: InkKind
  size: InkSize
  color: string
  points: readonly InkPoint[]
  zone?: InkZone
  gridId?: string
  now: number
}): Stroke {
  if (params.id === '' || params.documentId === '') {
    throw new RangeError('Un trait a besoin d’un identifiant et d’un document')
  }
  if (!Number.isInteger(params.page) || params.page < 1) {
    throw new RangeError('Un trait se trouve sur une page du PDF (à partir de 1)')
  }
  if (!(INK_COLORS as readonly string[]).includes(params.color)) {
    throw new RangeError('Couleur hors de la palette')
  }
  const [first, ...rest] = params.points
  if (!first || params.points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
    throw new RangeError('Un trait a au moins un point, aux coordonnées valides')
  }
  const inPage = (p: InkPoint): InkPoint => ({ x: clamp01(p.x), y: clamp01(p.y) })
  return {
    id: params.id,
    documentId: params.documentId,
    page: params.page,
    kind: params.kind,
    size: params.size,
    color: params.color,
    points: capped(thin(inPage(first), rest.map(inPage))),
    zone: params.zone ?? 'notes',
    ...(params.gridId ? { gridId: params.gridId } : {}),
    createdAt: params.now,
  }
}

const round2 = (value: number): number => Math.round(value * 100) / 100

/** Tracé SVG d'un trait, en points de la page (la couche est dessinée dans la taille de la page). */
export function strokePathData(stroke: Pick<Stroke, 'points'>, page: Size): string {
  const at = (p: InkPoint): string => `${round2(p.x * page.width)} ${round2(p.y * page.height)}`
  const [first, ...rest] = stroke.points
  if (!first) return ''
  // Un appui sans mouvement : segment minuscule, que le bout arrondi rend comme un point.
  if (rest.length === 0) return `M${at(first)} L${round2(first.x * page.width + 0.01)} ${round2(first.y * page.height)}`
  return `M${at(first)} ${rest.map((p) => `L${at(p)}`).join(' ')}`
}

/** Dernier trait tracé sur la page (pour « annuler ») ; le plus tard dans la liste l'emporte à date égale. */
export function lastStroke(strokes: readonly Stroke[], page: number): Stroke | undefined {
  let found: Stroke | undefined
  for (const stroke of strokes) {
    if (stroke.page === page && (!found || stroke.createdAt >= found.createdAt)) found = stroke
  }
  return found
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** Distance d'un point à une ligne brisée ; `Infinity` pour une ligne sans point. */
function distanceToLine(p: Point, line: readonly Point[]): number {
  const [first, ...rest] = line
  if (!first) return Infinity
  let nearest = rest.length === 0 ? Math.hypot(p.x - first.x, p.y - first.y) : Infinity
  let from = first
  for (const to of rest) {
    nearest = Math.min(nearest, distanceToSegment(p, from, to))
    from = to
  }
  return nearest
}

/**
 * Trait touché en `at` (gomme) : celui du dessus parmi ceux de la page à moins de `radius` points,
 * épaisseur du trait comprise. Les distances se mesurent en points, pas en fractions : une page
 * n'est pas carrée.
 */
export function strokeAt(
  strokes: readonly Stroke[],
  page: number,
  at: InkPoint,
  radius: number,
  pageSize: Size,
): Stroke | undefined {
  const toPoints = (p: InkPoint): Point => ({ x: p.x * pageSize.width, y: p.y * pageSize.height })
  const target = toPoints(at)
  const topFirst = strokes
    .map((stroke, order) => ({ stroke, order }))
    .filter(({ stroke }) => stroke.page === page)
    .sort((a, b) => b.stroke.createdAt - a.stroke.createdAt || b.order - a.order)
  for (const { stroke } of topFirst) {
    const reach = radius + (strokeWidth(stroke.kind, stroke.size) * pageSize.width) / 2
    const distance = distanceToLine(target, stroke.points.map(toPoints))
    if (distance <= reach) return stroke
  }
  return undefined
}

/**
 * Point du conteneur (en pixels) → point de la page (fractions), pour la vue courante. `region` est
 * la zone de page affichée (la page entière, ou une capture) : le contenu de la vue démarre à
 * `region.x`/`region.y`, et son échelle est celle de la page.
 */
export function localToPagePoint(local: Point, view: View, region: Region, page: Size): InkPoint {
  return {
    x: region.x + (local.x - view.x) / view.scale / page.width,
    y: region.y + (local.y - view.y) / view.scale / page.height,
  }
}

const NEXT_INK_SIZE: Record<InkSize, InkSize> = { fine: 'medium', medium: 'thick', thick: 'fine' }

export const nextInkSize = (size: InkSize): InkSize => NEXT_INK_SIZE[size]
