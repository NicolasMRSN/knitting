import type { Counter, TrackerState } from './types'

/**
 * Ce que le dernier rang a fait avancer, pour un compteur : un compteur attaché à une grille ne bouge pas sur un rang tricoté
 * sur une autre. Sans journal pour ce rang (projet d'avant, ou compteur tout neuf), on le considère avancé.
 */
export function advancedOn(counter: Counter, state: TrackerState): boolean {
  if (counter.kind === 'manual' || counter.gridId === undefined) return true
  const entry = state.trail?.[state.row - 1]
  return entry === undefined || entry.grids.includes(counter.gridId)
}
