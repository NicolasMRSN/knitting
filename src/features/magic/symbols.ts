import type { MagicMarker, SymbolId } from '../../domain/charts'

/** Couleurs douces proposées pour les marqueurs (contraste suffisant avec les symboles sombres). */
export const PALETTE: readonly { readonly name: string; readonly color: string }[] = [
  { name: 'Bleu clair', color: '#bcdcff' },
  { name: 'Orange', color: '#ffc08a' },
  { name: 'Rose', color: '#ffc2d9' },
  { name: 'Vert', color: '#bdeeb0' },
  { name: 'Violet', color: '#d9c2ff' },
  { name: 'Jaune', color: '#fff3a8' },
]

const FIRST_COLOR = '#bcdcff'

/** Nom court (sert de nom au marqueur) et description du symbole, pour la grille de démonstration. */
const SYMBOLS: Readonly<Record<SymbolId, { readonly name: string; readonly label: string }>> = {
  e: { name: 'Endroit', label: 'Endroit (case vide)' },
  d: { name: 'Envers', label: 'Envers (point)' },
  o: { name: 'Jeté', label: 'Jeté (rond vide)' },
  k: { name: '2 ensemble', label: '2 ensemble (barre)' },
}

export const symbolName = (symbolId: SymbolId): string => SYMBOLS[symbolId]?.name ?? symbolId

export const symbolLabel = (symbolId: SymbolId): string => SYMBOLS[symbolId]?.label ?? symbolId

/** Première couleur de la palette qu'aucun marqueur n'utilise encore (sinon la première). */
export function nextFreeColor(markers: readonly Pick<MagicMarker, 'color'>[]): string {
  const used = new Set(markers.map((marker) => marker.color))
  return PALETTE.find((entry) => !used.has(entry.color))?.color ?? FIRST_COLOR
}
