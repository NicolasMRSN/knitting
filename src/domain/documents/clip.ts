/**
 * Captures de zone : un morceau d'une page du PDF gardé sous les yeux (une torsade, un montage…).
 * On ne stocke pas d'image : seulement la zone, en coordonnées normalisées (0–1) de la page, que
 * pdf.js redessine nette à n'importe quel zoom. Le PDF d'origine n'est jamais modifié (ADR-0003).
 * Logique pure : pas de pdf.js, pas de DOM, pas d'horloge cachée.
 */
import { clampView, type Frame, type Size, type View } from '../charts'
import { pageFrame } from './document'

/** Zone d'une page, en fractions de sa largeur et de sa hauteur (origine en haut à gauche). */
export interface Region {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface Clip {
  readonly id: string
  readonly documentId: string
  readonly name: string
  readonly page: number
  readonly region: Region
  readonly createdAt: number
}

export const FULL_PAGE: Region = { x: 0, y: 0, w: 1, h: 1 }

/** Une zone plus petite que 2 % de la page n'est plus lisible : on refuse, on n'arrondit pas en silence. */
export const MIN_REGION_SPAN = 0.02
export const MAX_CLIP_NAME = 30

/** Tolérance des erreurs d'arrondi des calculs flottants aux bords de la page. */
const EDGE_TOLERANCE = 1e-9
const NAME_PREFIX = 'Note'

const isInPage = ({ x, y, w, h }: Region): boolean =>
  [x, y, w, h].every(Number.isFinite) &&
  x >= 0 &&
  y >= 0 &&
  w >= MIN_REGION_SPAN &&
  h >= MIN_REGION_SPAN &&
  x + w <= 1 + EDGE_TOLERANCE &&
  y + h <= 1 + EDGE_TOLERANCE

const cleanName = (name: string): string => name.trim().slice(0, MAX_CLIP_NAME).trim()

/** Premier « Note n » libre : on ne réutilise jamais le nom d'une capture encore présente. */
export function nextClipName(existing: readonly Clip[]): string {
  const taken = new Set(existing.map((clip) => clip.name))
  let number = 1
  while (taken.has(`${NAME_PREFIX} ${number}`)) number += 1
  return `${NAME_PREFIX} ${number}`
}

export function createClip(params: {
  id: string
  documentId: string
  name: string
  page: number
  region: Region
  existing: readonly Clip[]
  now: number
}): Clip {
  if (params.id === '' || params.documentId === '') {
    throw new RangeError('Une capture a besoin d’un identifiant et d’un document')
  }
  if (!Number.isInteger(params.page) || params.page < 1) {
    throw new RangeError('Une capture se trouve sur une page du PDF (à partir de 1)')
  }
  if (!isInPage(params.region)) {
    throw new RangeError('La zone de capture doit tenir dans la page et rester assez grande')
  }
  return {
    id: params.id,
    documentId: params.documentId,
    name: cleanName(params.name) || nextClipName(params.existing),
    page: params.page,
    region: params.region,
    createdAt: params.now,
  }
}

/** Renomme sans toucher au reste ; un nom vide garde l'ancien (on ne perd pas le titre par un champ effacé). */
export function renameClip(clip: Clip, name: string): Clip {
  return { ...clip, name: cleanName(name) || clip.name }
}

/** Le contenu d'une capture est la zone de la page, en points : même géométrie qu'une page entière. */
export function regionFrame(page: Size, region: Region, viewport: Size): Frame {
  return pageFrame({ width: page.width * region.w, height: page.height * region.h }, viewport)
}

/** Garde un segment de la page dans [0, 1] avec au moins la taille minimale (recule le début plutôt que de sortir). */
function fitSpan(start: number, span: number): readonly [origin: number, length: number] {
  const length = Math.min(1, Math.max(MIN_REGION_SPAN, span))
  return [Math.max(0, Math.min(start, 1 - length)), length]
}

/**
 * Zone de la page actuellement visible dans le conteneur : ce que « ＋ » enregistre.
 * `frame` décrit ce qu'on regarde (la page entière ou une capture) ; `parent` est la zone de page
 * que ce contenu occupe (`FULL_PAGE` pour la page), pour que la nouvelle zone soit toujours
 * exprimée par rapport à la page.
 */
export function visibleRegion(frame: Frame, view: View, parent: Region): Region {
  const { cellWidth: width, cellHeight: height } = frame.geometry
  const left = Math.max(0, -view.x / view.scale)
  const top = Math.max(0, -view.y / view.scale)
  const right = Math.min(width, (frame.viewport.width - view.x) / view.scale)
  const bottom = Math.min(height, (frame.viewport.height - view.y) / view.scale)
  const [x, w] = fitSpan(parent.x + (left / width) * parent.w, ((right - left) / width) * parent.w)
  const [y, h] = fitSpan(parent.y + (top / height) * parent.h, ((bottom - top) / height) * parent.h)
  return { x, y, w, h }
}

/** Fait glisser le bord de `start` vers l'intérieur du conteneur : de combien il manque pour que `value` soit à `margin` du bord. */
function shiftInto(value: number, size: number, margin: number): number {
  if (value < margin) return margin - value
  if (value > size - margin) return size - margin - value
  return 0
}

/**
 * Déplace la vue, au minimum, pour que `target` (un point de la page, en fractions) reste visible à `margin`
 * pixels des bords : le marqueur de colonne ne sort pas de l'écran quand on avance, même zoomé. Même vue si rien à faire.
 */
export function panToInclude(frame: Frame, view: View, region: Region, page: Size, target: { readonly x?: number | undefined; readonly y: number }, margin: number): View {
  const localY = (target.y - region.y) * page.height * view.scale + view.y
  // Sans abscisse (colonne masquée), la vue ne suit que la hauteur.
  const dx = target.x === undefined ? 0 : shiftInto((target.x - region.x) * page.width * view.scale + view.x, frame.viewport.width, margin)
  const dy = shiftInto(localY, frame.viewport.height, margin)
  if (dx === 0 && dy === 0) return view
  return clampView(frame, { ...view, x: view.x + dx, y: view.y + dy })
}
