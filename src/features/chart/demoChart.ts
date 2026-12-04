import type { Chart, ChartGeometry, MagicMarker, SymbolId } from '../../domain/charts'
import { createProject, type Project } from '../../domain/projects'

/** Tailles de case en unités d'image (le zoom ne change que l'échelle de l'ensemble). */
export const CELL_WIDTH = 30
export const CELL_HEIGHT = 26

export function geometryOf(chart: Chart): ChartGeometry {
  return { cols: chart.cols, rows: chart.rows, cellWidth: CELL_WIDTH, cellHeight: CELL_HEIGHT }
}

// Symboles de base compris de tous (pas de légende affichée) :
// e = endroit (case vide), d = envers (point), o = jeté (rond vide), k = 2 ensemble (barre)
const DEMO_ROWS = 48
const DEMO_COLS = 40

/** Bordures en envers + motif dentelle de 8 mailles qui dérive en diagonale tous les 4 rangs (maquette). */
function demoSymbol(row: number, zeroBasedCol: number): SymbolId {
  const c = zeroBasedCol
  if (c === 0 || c === DEMO_COLS - 1) return 'd'
  if (c < 4 || c >= DEMO_COLS - 4) return 'e'
  const j = (c - 4 + Math.floor((row - 1) / 4)) % 8
  if (row % 2 === 0) return j === 5 ? 'd' : 'e'
  if (j === 1) return 'o'
  return j === 2 ? 'k' : 'e'
}

export const DEMO_CHART: Chart = {
  rows: DEMO_ROWS,
  cols: DEMO_COLS,
  cells: Array.from({ length: DEMO_ROWS }, (_, r) =>
    Array.from({ length: DEMO_COLS }, (_, c) => demoSymbol(r + 1, c)),
  ),
}

export const DEMO_MARKERS: readonly MagicMarker[] = [
  { id: 'm1', name: 'Endroit', color: '#bcdcff', symbolId: 'e' },
  { id: 'm2', name: 'Jetés', color: '#ffc08a', symbolId: 'o' },
  { id: 'm3', name: 'Envers', color: '#ffc2d9', symbolId: 'd' },
]

/** Projet de départ tant que l'import de patrons n'existe pas : une grille de démonstration. */
/**
 * Identifiant fixe : au premier lancement la lecture peut tourner deux fois de suite (StrictMode, onglets
 * ouverts ensemble) ; avec un identifiant aléatoire on aurait deux projets de démonstration.
 */
const DEMO_PROJECT_ID = 'demo'

export function createDemoProject(): Project {
  return {
    ...createProject({
      id: DEMO_PROJECT_ID,
      name: 'Projet de démonstration',
      totalRows: DEMO_CHART.rows,
      totalStitches: DEMO_CHART.cols,
      now: Date.now(),
    }),
    markers: DEMO_MARKERS,
  }
}
