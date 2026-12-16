/**
 * Marqueurs magiques (ADR-0009) : colorer toutes les cases d'un même symbole et numéroter les suites.
 * Logique pure : le symbole vient du modèle de grille (jamais d'une comparaison de pixels),
 * le Patron reste immuable, les marqueurs sont une annotation du Projet.
 */

export type SymbolId = string

/** `cells[row - 1][col - 1]` : le rang 1 est le premier tableau (le bas du diagramme). */
export interface Chart {
  readonly rows: number
  readonly cols: number
  readonly cells: readonly (readonly SymbolId[])[]
}

export interface MagicMarker {
  readonly id: string
  readonly name: string
  readonly color: string
  readonly symbolId: SymbolId
  /** En pourcentage ; absent : opaque. Moins opaque, on voit encore le symbole sous la couleur. */
  readonly opacity?: number
}

/** Les bornes et le pas du réglage d'opacité d'un marqueur, en pourcentage. */
export const MARKER_OPACITY = { min: 20, max: 100, step: 10 } as const

export const isMarkerOpacity = (value: number): boolean => Number.isInteger(value) && value >= MARKER_OPACITY.min && value <= MARKER_OPACITY.max

/** Correction manuelle case par case : `markerId` pour ajouter, `null` pour retirer la couleur. */
export type Overrides = Readonly<Record<string, string | null>>

export interface Run {
  readonly markerId: string
  /** Première colonne de la suite (à partir de 1). */
  readonly start: number
  readonly length: number
}

export interface MagicInput {
  readonly id: string
  readonly symbolId: SymbolId
  readonly color: string
  readonly name: string
}

/** « Plus de 3 cases de la même couleur » → un nombre. */
export const RUN_MIN_LENGTH = 4

export const overrideKey = (row: number, col: number): string => `${row},${col}`

function symbolAt(chart: Chart, row: number, col: number): SymbolId {
  const symbol = chart.cells[row - 1]?.[col - 1]
  if (row < 1 || row > chart.rows || col < 1 || col > chart.cols || symbol === undefined) {
    throw new RangeError(`Case hors grille : rang ${row}, colonne ${col}`)
  }
  return symbol
}

/**
 * Marqueur d'une case : la correction manuelle l'emporte, sinon le premier marqueur
 * qui porte le symbole de la case, sinon `null`.
 */
export function resolveMarker(
  chart: Chart,
  markers: readonly MagicMarker[],
  overrides: Overrides,
  row: number,
  col: number,
): string | null {
  const symbol = symbolAt(chart, row, col)
  const key = overrideKey(row, col)
  if (key in overrides) return overrides[key] ?? null
  return markers.find((marker) => marker.symbolId === symbol)?.id ?? null
}

export function resolveRow(
  chart: Chart,
  markers: readonly MagicMarker[],
  overrides: Overrides,
  row: number,
): (string | null)[] {
  return Array.from({ length: chart.cols }, (_, index) =>
    resolveMarker(chart, markers, overrides, row, index + 1),
  )
}

/** Suites de cases consécutives du même marqueur, longues d'au moins `minLength`. */
export function runs(resolvedRow: readonly (string | null)[], minLength = RUN_MIN_LENGTH): Run[] {
  const found: Run[] = []
  let start = 0
  for (let index = 1; index <= resolvedRow.length; index++) {
    const current = resolvedRow[start]
    if (index < resolvedRow.length && resolvedRow[index] === current) continue
    const length = index - start
    if (current != null && length >= minLength) {
      found.push({ markerId: current, start: start + 1, length })
    }
    start = index
  }
  return found
}

export function countSymbol(chart: Chart, symbolId: SymbolId): number {
  return chart.cells.reduce(
    (total, row) => total + row.filter((symbol) => symbol === symbolId).length,
    0,
  )
}

export function countMarker(
  chart: Chart,
  markers: readonly MagicMarker[],
  overrides: Overrides,
  markerId: string,
): number {
  let total = 0
  for (let row = 1; row <= chart.rows; row++) {
    total += resolveRow(chart, markers, overrides, row).filter((id) => id === markerId).length
  }
  return total
}

/**
 * 🪄 Colorer : un seul marqueur par symbole. S'il existe, il change de couleur
 * (et de nom si un nom est saisi) ; sinon on en crée un.
 */
export function applyMagic(markers: readonly MagicMarker[], input: MagicInput): MagicMarker[] {
  const name = input.name.trim()
  if (markers.some((marker) => marker.symbolId === input.symbolId)) {
    return markers.map((marker) =>
      marker.symbolId === input.symbolId
        ? { ...marker, color: input.color, name: name || marker.name }
        : marker,
    )
  }
  return [
    ...markers,
    { id: input.id, name: name || input.symbolId, color: input.color, symbolId: input.symbolId },
  ]
}

export function updateMarker(
  markers: readonly MagicMarker[],
  id: string,
  patch: { readonly color?: string; readonly name?: string; readonly opacity?: number },
): readonly MagicMarker[] {
  if (patch.opacity !== undefined && !isMarkerOpacity(patch.opacity)) throw new RangeError(`Opacité hors bornes : ${patch.opacity}`)
  if (!markers.some((marker) => marker.id === id)) return markers
  return markers.map((marker) =>
    marker.id === id
      ? {
          ...marker,
          color: patch.color ?? marker.color,
          name: patch.name?.trim() || marker.name,
          ...(patch.opacity === undefined ? {} : { opacity: patch.opacity }),
        }
      : marker,
  )
}

/** Supprime le marqueur et les corrections manuelles qui le visaient. */
export function removeMarker(
  markers: readonly MagicMarker[],
  overrides: Overrides,
  id: string,
): { markers: MagicMarker[]; overrides: Overrides } {
  return {
    markers: markers.filter((marker) => marker.id !== id),
    overrides: Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== id)),
  }
}

/** Mode « case par case » : une case de ce marqueur en sort, les autres y entrent. */
export function toggleOverride(
  chart: Chart,
  markers: readonly MagicMarker[],
  overrides: Overrides,
  markerId: string,
  row: number,
  col: number,
): Overrides {
  const inMarker = resolveMarker(chart, markers, overrides, row, col) === markerId
  return { ...overrides, [overrideKey(row, col)]: inMarker ? null : markerId }
}
