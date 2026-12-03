/**
 * Géométrie pure de la grille « image dans un conteneur fixe » (ADR-0009, CLAUDE.md règle 9).
 *
 * Un seul `View` (échelle uniforme + déplacement) décrit tout : aucun état caché, aucune horloge,
 * aucun DOM. Les animations et les gestes vivent dans la couche UI ; elle appelle ces fonctions.
 * Repère : x/y sont des pixels écran, le rang 1 est en bas de l'image, la colonne 1 à droite
 * (le tricot se lit de droite à gauche : la colonne 1 est la première maille tricotée).
 */

export interface ChartGeometry {
  readonly cols: number
  readonly rows: number
  readonly cellWidth: number
  readonly cellHeight: number
}

export interface Size {
  readonly width: number
  readonly height: number
}

export interface Point {
  readonly x: number
  readonly y: number
}

/** Transformation appliquée à l'image : `translate(x, y) scale(scale)`. */
export interface View {
  readonly scale: number
  readonly x: number
  readonly y: number
}

/** Ce dont chaque calcul a besoin : la grille et le conteneur qui la montre. */
export interface Frame {
  readonly geometry: ChartGeometry
  readonly viewport: Size
}

export interface CellRef {
  readonly row: number
  readonly stitch: number
}

export interface PinchStart {
  readonly distance: number
  readonly scale: number
  /** Point de l'image (coordonnées image) qui doit rester entre les doigts. */
  readonly anchorX: number
  readonly anchorY: number
}

export const MAX_SCALE = 4
export const DEFAULT_VISIBLE_ROWS = 20
const MIN_SCALE_RATIO = 0.5
const WORK_SCALE_MIN_RATIO = 1.5
const FIT_TOLERANCE = 0.03
const LOW_DETAIL_CELL_PX = 12
const ROW_MARGIN_CELLS = 3
const COL_MARGIN_CELLS = 1.5
const MOVE_EPSILON = 0.5

export function contentSize({ cols, rows, cellWidth, cellHeight }: ChartGeometry): Size {
  return { width: cols * cellWidth, height: rows * cellHeight }
}

/** Échelle « tout voir » : le tableau entier tient dans le conteneur. */
export function fitScale({ geometry, viewport }: Frame): number {
  const content = contentSize(geometry)
  return Math.min(viewport.width / content.width, viewport.height / content.height)
}

/** Zoom de travail : environ `visibleRows` rangs visibles (jamais moins de 1,5 × « tout voir »). */
export function workScale(frame: Frame, visibleRows: number = DEFAULT_VISIBLE_ROWS): number {
  const { geometry, viewport } = frame
  return Math.max(
    fitScale(frame) * WORK_SCALE_MIN_RATIO,
    viewport.height / (visibleRows * geometry.cellHeight),
  )
}

export function clampScale(frame: Frame, scale: number): number {
  return Math.max(fitScale(frame) * MIN_SCALE_RATIO, Math.min(MAX_SCALE, scale))
}

export function isFit(frame: Frame, scale: number): boolean {
  const fit = fitScale(frame)
  return Math.abs(scale - fit) < fit * FIT_TOLERANCE
}

/** Cases minuscules : l'UI passe en mode « image » (pas de détails de case). */
export function isLowDetail({ geometry }: Frame, scale: number): boolean {
  return geometry.cellWidth * scale < LOW_DETAIL_CELL_PX
}

/** Pourcentage affiché dans le badge de zoom, relatif au zoom de travail. */
export function zoomPercent(frame: Frame, scale: number): number {
  return Math.round((scale / workScale(frame)) * 100)
}

/**
 * Image plus petite que le conteneur : elle flotte librement dedans ;
 * plus grande : elle ne quitte jamais les bords.
 */
export function clampAxis(value: number, size: number, viewSize: number): number {
  return size <= viewSize
    ? Math.min(Math.max(value, 0), viewSize - size)
    : Math.min(0, Math.max(value, viewSize - size))
}

export function clampView(frame: Frame, view: View): View {
  const content = contentSize(frame.geometry)
  return {
    scale: view.scale,
    x: clampAxis(view.x, content.width * view.scale, frame.viewport.width),
    y: clampAxis(view.y, content.height * view.scale, frame.viewport.height),
  }
}

export function fitView(frame: Frame): View {
  const scale = fitScale(frame)
  const content = contentSize(frame.geometry)
  return {
    scale,
    x: (frame.viewport.width - content.width * scale) / 2,
    y: (frame.viewport.height - content.height * scale) / 2,
  }
}

/** Bord gauche de la colonne, en unités d'image : la colonne 1 est à droite, la dernière à gauche. */
export function colLeft(geometry: Pick<ChartGeometry, 'cols' | 'cellWidth'>, stitch: number): number {
  return (geometry.cols - stitch) * geometry.cellWidth
}

/** Centre le rang et la colonne en cours à l'échelle demandée (bornée). */
export function centerOn(frame: Frame, scale: number, row: number, stitch: number): View {
  const { geometry, viewport } = frame
  const next = clampScale(frame, scale)
  return clampView(frame, {
    scale: next,
    x: viewport.width / 2 - (colLeft(geometry, stitch) + geometry.cellWidth / 2) * next,
    y: viewport.height / 2 - (geometry.rows - row + 0.5) * geometry.cellHeight * next,
  })
}

/** Zoom autour d'un point du conteneur (le point sous le doigt ne bouge pas). */
export function zoomAt(frame: Frame, view: View, nextScale: number, fx: number, fy: number): View {
  const scale = clampScale(frame, nextScale)
  const anchorX = (fx - view.x) / view.scale
  const anchorY = (fy - view.y) / view.scale
  return clampView(frame, { scale, x: fx - anchorX * scale, y: fy - anchorY * scale })
}

export function panBy(frame: Frame, view: View, dx: number, dy: number): View {
  return clampView(frame, { scale: view.scale, x: view.x + dx, y: view.y + dy })
}

/** Double-tap : « tout voir » ⇄ zoom de travail centré sur le rang et la colonne en cours. */
export function toggleFit(frame: Frame, view: View, row: number, stitch: number): View {
  return isFit(frame, view.scale)
    ? centerOn(frame, workScale(frame), row, stitch)
    : fitView(frame)
}

/** Vue intermédiaire pour une transition douce (`t` entre 0 et 1). */
export function lerpView(from: View, to: View, t: number): View {
  return {
    scale: from.scale + (to.scale - from.scale) * t,
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
  }
}

export function easeOutCubic(t: number): number {
  const p = Math.min(1, Math.max(0, t))
  return 1 - Math.pow(1 - p, 3)
}

/** Les points sont en coordonnées du conteneur (pas de la page). */
export function beginPinch(view: View, a: Point, b: Point): PinchStart {
  return {
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    scale: view.scale,
    anchorX: ((a.x + b.x) / 2 - view.x) / view.scale,
    anchorY: ((a.y + b.y) / 2 - view.y) / view.scale,
  }
}

export function pinchView(frame: Frame, start: PinchStart, a: Point, b: Point): View {
  const scale = clampScale(frame, (start.scale * Math.hypot(a.x - b.x, a.y - b.y)) / start.distance)
  return clampView(frame, {
    scale,
    x: (a.x + b.x) / 2 - start.anchorX * scale,
    y: (a.y + b.y) / 2 - start.anchorY * scale,
  })
}

/**
 * La vue ne suit que près du bord : sinon c'est la ligne surlignée qui monte ou descend.
 * Renvoie la même référence quand rien ne bouge.
 */
export function ensureRowVisible(
  frame: Frame,
  view: View,
  row: number,
  mode: 'edge' | 'center' = 'edge',
): View {
  const { geometry, viewport } = frame
  const h = geometry.cellHeight * view.scale
  const offset = (geometry.rows - row) * h
  const top = view.y + offset
  let nextY = view.y
  if (mode === 'center') {
    nextY = viewport.height / 2 - (offset + h / 2)
  } else {
    const margin = Math.min(ROW_MARGIN_CELLS * h, viewport.height / 3)
    if (top - margin < 0) nextY = view.y + (margin - top)
    else if (top + h + margin > viewport.height) nextY = view.y - (top + h + margin - viewport.height)
  }
  return Math.abs(nextY - view.y) > MOVE_EPSILON ? clampView(frame, { ...view, y: nextY }) : view
}

export function ensureColVisible(frame: Frame, view: View, stitch: number): View {
  const { geometry, viewport } = frame
  const w = geometry.cellWidth * view.scale
  const left = view.x + colLeft(geometry, stitch) * view.scale
  const margin = w * COL_MARGIN_CELLS
  let nextX = view.x
  if (left - margin < 0) nextX = view.x + (margin - left)
  else if (left + w + margin > viewport.width) nextX = view.x - (left + w + margin - viewport.width)
  return Math.abs(nextX - view.x) > MOVE_EPSILON ? clampView(frame, { ...view, x: nextX }) : view
}

/** Colonne sous une abscisse du conteneur, bornée à la grille (poignée glissable). */
export function columnAt(frame: Frame, view: View, x: number): number {
  const { cols, cellWidth } = frame.geometry
  const column = cols - Math.floor((x - view.x) / (cellWidth * view.scale))
  return Math.max(1, Math.min(cols, column))
}

/** Case sous un point du conteneur, ou `null` hors de l'image (rang 1 en bas). */
export function cellAt(frame: Frame, view: View, point: Point): CellRef | null {
  const { geometry } = frame
  const content = contentSize(geometry)
  const x = (point.x - view.x) / view.scale
  const y = (point.y - view.y) / view.scale
  if (x < 0 || y < 0 || x >= content.width || y >= content.height) return null
  return {
    row: geometry.rows - Math.floor(y / geometry.cellHeight),
    stitch: geometry.cols - Math.floor(x / geometry.cellWidth),
  }
}

/** Un numéro de colonne sur N quand les cases sont étroites. */
export function colLabelStep(cellWidthPx: number): number {
  if (cellWidthPx >= 20) return 1
  if (cellWidthPx >= 12) return 2
  if (cellWidthPx >= 8) return 5
  return 10
}

/** Un numéro de rang sur N quand les cases sont basses. */
export function rowLabelStep(cellHeightPx: number): number {
  if (cellHeightPx >= 14) return 1
  if (cellHeightPx >= 8) return 5
  return 10
}
