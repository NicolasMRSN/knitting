/**
 * Session d'édition des marqueurs magiques (ADR-0009) : ce que l'utilisateur est en train de faire
 * dans le panneau 🪄. Logique pure : le panneau et la grille ne font que relayer les gestes ici ;
 * les marqueurs et corrections eux-mêmes restent une annotation du Projet.
 */
import {
  applyMagic,
  removeMarker,
  toggleOverride,
  updateMarker,
  type Chart,
  type MagicMarker,
  type Overrides,
  type SymbolId,
} from './markers'

/** Case d'exemple : on la touche, la baguette colore ensuite toutes les cases du même symbole. */
export interface Sample {
  readonly row: number
  readonly col: number
  readonly symbolId: SymbolId
}

export interface MagicSession {
  /** Marqueur en cours de modification ; `null` = « Nouveau ». */
  readonly selectedId: string | null
  readonly sample: Sample | null
  /** Case par case : chaque case touchée entre dans le marqueur ou en sort. */
  readonly manual: boolean
  /** Couleur du marqueur à créer. */
  readonly newColor: string
}

export function initialSession(newColor: string): MagicSession {
  return { selectedId: null, sample: null, manual: false, newColor }
}

/** Toucher une case : correction manuelle si un marqueur est en case par case, sinon nouvel exemple. */
export function tapCell(
  session: MagicSession,
  chart: Chart,
  markers: readonly MagicMarker[],
  overrides: Overrides,
  row: number,
  col: number,
): { session: MagicSession; overrides: Overrides } {
  if (session.selectedId !== null && session.manual) {
    return { session, overrides: toggleOverride(chart, markers, overrides, session.selectedId, row, col) }
  }
  const symbolId = chart.cells[row - 1]?.[col - 1]
  if (symbolId === undefined) throw new RangeError(`Case hors grille : rang ${row}, colonne ${col}`)
  const existing = markers.find((marker) => marker.symbolId === symbolId)
  return {
    session: {
      selectedId: null,
      manual: false,
      sample: { row, col, symbolId },
      newColor: existing?.color ?? session.newColor,
    },
    overrides,
  }
}

export function selectMarker(session: MagicSession, id: string | null): MagicSession {
  return { ...session, selectedId: id, manual: false, sample: id === null ? session.sample : null }
}

export function toggleManual(session: MagicSession): MagicSession {
  return session.selectedId === null ? session : { ...session, manual: !session.manual }
}

/** Choisir une couleur : recolore le marqueur sélectionné, sinon fixe celle du futur marqueur. */
export function pickColor(
  session: MagicSession,
  markers: readonly MagicMarker[],
  color: string,
): { session: MagicSession; markers: readonly MagicMarker[] } {
  if (session.selectedId !== null) {
    return { session, markers: updateMarker(markers, session.selectedId, { color }) }
  }
  return { session: { ...session, newColor: color }, markers }
}

/** 🪄 Colorer toutes les cases du symbole d'exemple ; le marqueur obtenu devient la sélection. */
export function applySample(
  session: MagicSession,
  markers: readonly MagicMarker[],
  name: string,
  newId: string,
): { session: MagicSession; markers: readonly MagicMarker[] } {
  if (session.sample === null) return { session, markers }
  const { symbolId } = session.sample
  // Un seul marqueur par symbole : on recolore l'existant, sinon on crée celui de `newId`.
  const existing = markers.find((marker) => marker.symbolId === symbolId)
  return {
    session: { ...session, selectedId: existing ? existing.id : newId, sample: null, manual: false },
    markers: applyMagic(markers, { id: newId, symbolId, color: session.newColor, name }),
  }
}

/** Supprime le marqueur sélectionné (le panneau demande une confirmation avant d'appeler ceci). */
export function deleteSelected(
  session: MagicSession,
  markers: readonly MagicMarker[],
  overrides: Overrides,
): { session: MagicSession; markers: readonly MagicMarker[]; overrides: Overrides } {
  if (session.selectedId === null) return { session, markers, overrides }
  const removed = removeMarker(markers, overrides, session.selectedId)
  return { session: { ...session, selectedId: null, manual: false }, markers: removed.markers, overrides: removed.overrides }
}
