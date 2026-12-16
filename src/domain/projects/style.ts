import { isMarkerOpacity, MARKER_OPACITY } from '../charts'
import { parseMarkColor } from '../pagegrid'
import type { Project } from './project'

/** Les couleurs choisies pour les marqueurs de rang et de colonne (retour QA du 12 déc.). Codes « #rrggbb ». */
export interface MarkerStyle {
  readonly rowColor: string
  readonly columnColor: string
  /** Voile du reste de la grille, en rang « inversé ». */
  readonly veilColor: string
  /** Le voile change de couleur entre rang pair et rang impair du projet. */
  readonly parity: boolean
  readonly oddColor: string
  readonly evenColor: string
}

export const DEFAULT_MARKER_STYLE: MarkerStyle = {
  rowColor: '#f2b705',
  columnColor: '#d9663f',
  veilColor: '#7846a0',
  parity: false,
  oddColor: '#3a78c2',
  evenColor: '#d9663f',
}

export const markerStyleOf = (project: Project): MarkerStyle => project.markerStyle ?? DEFAULT_MARKER_STYLE

/** La couleur du voile sur le rang `row` du projet (le grand « Rang », pour que l'alternance ne casse pas aux répétitions). */
export function veilColorOf(style: MarkerStyle, row: number): string {
  if (!style.parity) return style.veilColor
  return row % 2 === 0 ? style.evenColor : style.oddColor
}

/** Les couleurs telles qu'elles s'affichent à un rang donné (le voile suit déjà pair / impair). */
export interface MarkerColors {
  readonly row: string
  readonly column: string
  readonly veil: string
}

export const markerColorsOf = (style: MarkerStyle, row: number): MarkerColors => ({
  row: style.rowColor,
  column: style.columnColor,
  veil: veilColorOf(style, row),
})

const channels = (color: string): readonly [number, number, number] => {
  const value = Number.parseInt(color.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/** La couleur diluée (`alpha` de 0 à 1), pour voiler sans cacher. */
export const tint = (color: string, alpha: number): string => `rgba(${channels(color).join(', ')}, ${alpha})`

const INK = '#1f1a24'
const PAPER = '#ffffff'

/** Luminance relative (WCAG) d'une couleur « #rrggbb ». */
const luminance = (color: string): number => {
  const [r, g, b] = channels(color).map((channel) => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const contrast = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/** L'encre (sombre ou blanche) la plus lisible sur une couleur choisie librement. */
export function readableOn(color: string): string {
  const light = luminance(color)
  return contrast(light, luminance(INK)) >= contrast(light, luminance(PAPER)) ? INK : PAPER
}

/**
 * Règle l'opacité d'une couleur de case sur les grilles du PDF (un marqueur magique = une couleur).
 * Une couleur opaque ne garde rien ; même projet quand rien ne change.
 */
export function setMarkOpacity(project: Project, color: string, opacity: number, now: number): Project {
  const key = parseMarkColor(color)
  if (key === null) throw new RangeError(`Couleur illisible : ${color}`)
  if (!isMarkerOpacity(opacity)) throw new RangeError(`Opacité hors bornes : ${opacity}`)
  const { markOpacity = {}, ...rest } = project
  if ((markOpacity[key] ?? MARKER_OPACITY.max) === opacity) return project
  const others = Object.entries(markOpacity).filter(([other]) => other !== key)
  const entries = opacity === MARKER_OPACITY.max ? others : [...others, [key, opacity] as const]
  const updatedAt = Math.max(project.updatedAt, now)
  return entries.length === 0 ? { ...rest, updatedAt } : { ...rest, markOpacity: Object.fromEntries(entries), updatedAt }
}

const COLOR_KEYS =['rowColor', 'columnColor', 'veilColor', 'oddColor', 'evenColor'] as const

/** Change des couleurs ou l'alternance. Refuse ce qui n'est pas un code de couleur ; même projet quand rien ne change. */
export function setMarkerStyle(project: Project, patch: Partial<MarkerStyle>, now: number): Project {
  const current = markerStyleOf(project)
  const next = { ...current, ...patch }
  for (const key of COLOR_KEYS) {
    const color = parseMarkColor(next[key])
    if (color === null) throw new RangeError(`Couleur illisible : ${next[key]}`)
    next[key] = color
  }
  if (COLOR_KEYS.every((key) => next[key] === current[key]) && next.parity === current.parity) return project
  return { ...project, markerStyle: next, updatedAt: Math.max(project.updatedAt, now) }
}
