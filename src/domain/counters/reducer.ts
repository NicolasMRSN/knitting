import { followValue, ruleDone, ruleDue } from './counters'
import type { Counter, ReduceResult, TrackerEvent, TrackerState, TriggeredReminder } from './types'

export function createTracker(p: { totalRows?: number | undefined; totalStitches: number }): TrackerState {
  if (p.totalRows !== undefined && (!Number.isInteger(p.totalRows) || p.totalRows < 1)) throw new RangeError('totalRows doit être un entier ≥ 1')
  if (!Number.isInteger(p.totalStitches) || p.totalStitches < 1) throw new RangeError('totalStitches doit être un entier ≥ 1')
  return {
    row: 1,
    stitch: 1,
    ...(p.totalRows === undefined ? {} : { totalRows: p.totalRows }),
    totalStitches: p.totalStitches,
    counters: [],
  }
}

const unchanged = (state: TrackerState): ReduceResult => ({ state, triggered: [] })
const changed = (state: TrackerState, triggered: readonly TriggeredReminder[] = []): ReduceResult => ({ state, triggered })

function mapCounter(state: TrackerState, id: string, fn: (c: Counter) => Counter): ReduceResult {
  const current = state.counters.find((c) => c.id === id)
  if (!current) return unchanged(state)
  const next = fn(current)
  if (next === current) return unchanged(state)
  return changed({ ...state, counters: state.counters.map((c) => (c === current ? next : c)) })
}

function remindersAt(state: TrackerState, row: number): TriggeredReminder[] {
  return state.counters.flatMap((c) =>
    c.kind === 'rule' && ruleDue(c, row)
      ? [{ counterId: c.id, name: c.name, row, occurrence: (row - c.startRow) / c.every, of: c.times }]
      : [],
  )
}

/**
 * Cœur du suivi : `(état, événement) → (nouvel état, rappels déclenchés)`. Pur, sans horloge ni stockage.
 * Les rappels sont dérivés du rang courant, jamais stockés ; PREV_ROW est l'inverse exact de NEXT_ROW.
 */
export function reduce(state: TrackerState, event: TrackerEvent): ReduceResult {
  switch (event.type) {
    case 'NEXT_ROW': {
      if (state.totalRows !== undefined && state.row >= state.totalRows) return unchanged(state)
      const row = state.row + 1
      return changed({ ...state, row }, remindersAt(state, row))
    }
    case 'PREV_ROW':
      return state.row <= 1 ? unchanged(state) : changed({ ...state, row: state.row - 1 })
    case 'SET_COLUMN': {
      if (!Number.isInteger(event.stitch)) return unchanged(state)
      const stitch = Math.min(state.totalStitches, Math.max(1, event.stitch))
      return stitch === state.stitch ? unchanged(state) : changed({ ...state, stitch })
    }
    case 'INCREMENT':
      return mapCounter(state, event.id, (c) => (c.kind === 'manual' ? { ...c, value: c.value + 1 } : c))
    case 'DECREMENT':
      // « Retirer 1 » sur tous les compteurs : un compteur lié au rang ou à une règle se calcule depuis son rang de départ,
      // on le recule donc (d'un rang, ou d'une répétition pour une règle : ses rangs de rappel ne bougent pas).
      return mapCounter(state, event.id, (c) => {
        switch (c.kind) {
          case 'manual':
            return c.value > 0 ? { ...c, value: c.value - 1 } : c
          case 'follow':
            return followValue(c, state.row) > 0 ? { ...c, startRow: c.startRow + 1 } : c
          case 'rule':
            return ruleDone(c, state.row) > 0 ? { ...c, startRow: c.startRow + c.every } : c
        }
      })
    case 'RESET':
      return mapCounter(state, event.id, (c) => {
        if (c.kind === 'manual') return c.value === 0 ? c : { ...c, value: 0 }
        return c.startRow === state.row ? c : { ...c, startRow: state.row }
      })
    case 'ADD_COUNTER':
      return state.counters.some((c) => c.id === event.counter.id) ? unchanged(state) : changed({ ...state, counters: [...state.counters, event.counter] })
    case 'RENAME_COUNTER': {
      const name = event.name.trim()
      return mapCounter(state, event.id, (c) => (name === '' || name === c.name ? c : { ...c, name }))
    }
    case 'REMOVE_COUNTER':
      return state.counters.some((c) => c.id === event.id) ? changed({ ...state, counters: state.counters.filter((c) => c.id !== event.id) }) : unchanged(state)
  }
}
