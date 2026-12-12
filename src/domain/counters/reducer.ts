import { followValue, ruleDone, ruleDue } from './counters'
import { linkItems, linkedWith, pruneLinks } from './links'
import type { Counter, LinkedTap, ReduceResult, TrackerEvent, TrackerState, TriggeredReminder } from './types'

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

/** Au-delà, les rangs les plus anciens sortent du journal : il grossirait sans fin (il est réécrit à chaque tap). */
export const MAX_TRAIL_ROWS = 5000
/** Combien de « + » / « − » sur des compteurs liés on sait défaire. */
export const MAX_TAPS = 20

/** Le curseur de colonne est au milieu de sa case tant qu'on ne l'a pas posé ailleurs. */
export const MIDDLE_OFFSET = 0.5

const unchanged = (state: TrackerState): ReduceResult => ({ state, triggered: [] })
const changed = (state: TrackerState, triggered: readonly TriggeredReminder[] = []): ReduceResult => ({ state, triggered })

function mapCounter(state: TrackerState, id: string, fn: (c: Counter) => Counter): ReduceResult {
  const current = state.counters.find((c) => c.id === id)
  if (!current) return unchanged(state)
  const next = fn(current)
  if (next === current) return unchanged(state)
  return changed({ ...state, counters: state.counters.map((c) => (c === current ? next : c)) })
}

/** Jusqu'où en est un compteur qui suit les rangs ; un compteur à la main n'avance pas avec eux. */
const progress = (c: Counter, row: number): number => {
  if (c.kind === 'manual') return 0
  return c.kind === 'follow' ? Math.max(0, row - c.startRow) : ruleDone(c, row)
}

/** Ce qu'on lit sur la tuile : ce qui dit si un geste a vraiment fait bouger le compteur. */
const reading = (c: Counter, row: number): number => (c.kind === 'manual' ? c.value : progress(c, row))

/** Un cran de plus (entraîné par un lien) ; une règle ne dépasse jamais son nombre de fois. */
function bumpUp(c: Counter, row: number): Counter {
  if (c.kind === 'manual') return { ...c, value: c.value + 1 }
  if (c.kind === 'follow') return { ...c, startRow: Math.min(c.startRow, row) - 1 }
  return ruleDone(c, row) >= c.times ? c : { ...c, startRow: Math.min(c.startRow, row) - c.every }
}

/**
 * « Retirer 1 » : un compteur à la main descend ; un compteur lié au rang ou à une règle se calcule depuis son rang de départ,
 * on le recule donc (d'un rang, ou d'une répétition pour une règle : ses rangs de rappel ne bougent pas).
 */
function bumpDown(c: Counter, row: number): Counter {
  if (c.kind === 'manual') return c.value > 0 ? { ...c, value: c.value - 1 } : c
  if (c.kind === 'follow') return followValue(c, row) > 0 ? { ...c, startRow: c.startRow + 1 } : c
  return ruleDone(c, row) > 0 ? { ...c, startRow: c.startRow + c.every } : c
}

/** Les compteurs liés à l'un de `movers` sans avoir bougé d'eux-mêmes : chacun ne compte qu'une fois par rang. */
function partnersOf(counters: readonly Counter[], movers: ReadonlySet<string>): ReadonlySet<string> {
  const partners = new Set<string>()
  for (const id of movers) {
    for (const partner of linkedWith(counters, id)) if (!movers.has(partner.id)) partners.add(partner.id)
  }
  return partners
}

/** Les compteurs attachés à une grille que ce rang ne touche pas : ils gardent leur valeur. */
const heldOn = (counters: readonly Counter[], grids: readonly string[]): readonly string[] =>
  counters.filter((c) => c.kind !== 'manual' && c.gridId !== undefined && !grids.includes(c.gridId)).map((c) => c.id)

/** Un compteur resté sur place : son départ suit le rang. */
const holdBack = (c: Counter, held: ReadonlySet<string>, rows: 1 | -1): Counter =>
  c.kind !== 'manual' && held.has(c.id) ? { ...c, startRow: c.startRow + rows } : c

const without = <T>(record: Readonly<Record<string, T>> | undefined, ...rows: readonly number[]): Record<string, T> => {
  const dropped = new Set(rows.map(String))
  return Object.fromEntries(Object.entries(record ?? {}).filter(([row]) => !dropped.has(row)))
}

/** Les mémoires de l'état, absentes quand elles sont vides. */
const withoutKeys = (state: TrackerState, keys: readonly ('trail' | 'redo' | 'taps')[]): TrackerState =>
  Object.fromEntries(Object.entries(state).filter(([name]) => !(keys as readonly string[]).includes(name))) as unknown as TrackerState

/** Un journal vide ne reste pas dans l'état. */
const withOptional = <K extends 'trail' | 'redo' | 'taps'>(state: TrackerState, key: K, value: NonNullable<TrackerState[K]>): TrackerState => {
  if (Object.keys(value).length === 0) return withoutKeys(state, [key])
  return { ...state, [key]: value }
}

/** Les compteurs ou leurs liens changent : ce qu'on avait mémorisé pour refaire ne vaut plus. */
const forget = (state: TrackerState, ...keys: readonly ('redo' | 'taps')[]): TrackerState => withoutKeys(state, keys)

const sameMembers = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id) => b.includes(id))

function remindersAt(counters: readonly Counter[], movers: ReadonlySet<string>, row: number): TriggeredReminder[] {
  return counters.flatMap((c) =>
    c.kind === 'rule' && movers.has(c.id) && ruleDue(c, row)
      ? [{ counterId: c.id, name: c.name, row, occurrence: (row - c.startRow) / c.every, of: c.times }]
      : [],
  )
}

function nextRow(state: TrackerState, shown: readonly string[]): ReduceResult {
  if (state.totalRows !== undefined && state.row >= state.totalRows) return unchanged(state)
  const row = state.row + 1
  const undone = state.redo?.[state.row]
  const again = undone && sameMembers(undone.shown, shown) ? undone : undefined
  const grids = again?.grids ?? shown
  const held = new Set(again?.held ?? heldOn(state.counters, shown))
  const shifted = state.counters.map((c) => holdBack(c, held, 1))
  const movers = new Set(shifted.filter((c, index) => progress(c, row) > progress(state.counters[index] as Counter, state.row)).map((c) => c.id))
  const partners = again ? new Set(again.pushed) : partnersOf(shifted, movers)
  const pushed: string[] = []
  const counters = shifted.map((c) => {
    if (!partners.has(c.id)) return c
    const next = bumpUp(c, row)
    if (next !== c) pushed.push(c.id)
    return next
  })
  const journal = shown.length > 0 || held.size > 0 || counters.some((c) => c.link !== undefined)
  const older = without(state.trail, state.row, state.row - MAX_TRAIL_ROWS)
  const trail = journal ? { ...older, [state.row]: { grids, pushed, held: [...held] } } : older
  const moved = withOptional(withOptional({ ...state, row, counters }, 'trail', trail), 'redo', without(state.redo, state.row))
  return { state: moved, triggered: remindersAt(counters, movers, row), grids }
}

/**
 * Inverse exact de `nextRow` : le journal dit quelles grilles et quels compteurs le rang avait fait avancer. Un rang qui n'y est
 * pas (projet d'avant, ou sans grille ni lien) n'entraîne aucun compteur lié.
 */
function previousRow(state: TrackerState, shown: readonly string[], stuck: readonly string[]): ReduceResult {
  if (state.row <= 1) return unchanged(state)
  const row = state.row - 1
  const entry = state.trail?.[row]
  const grids = (entry?.grids ?? shown).filter((id) => !stuck.includes(id))
  const held = entry?.held ?? heldOn(state.counters, shown)
  const pushed = entry?.pushed ?? []
  const kept = new Set(held)
  const lowered = new Set(pushed)
  const counters = state.counters.map((c) => holdBack(lowered.has(c.id) ? bumpDown(c, state.row) : c, kept, -1))
  const remember = shown.length > 0 || held.length > 0 || counters.some((c) => c.link !== undefined)
  const older = without(state.redo, row, row + MAX_TRAIL_ROWS)
  const redo = remember ? { ...older, [row]: { grids, pushed, held, shown } } : older
  const back = withOptional(withOptional({ ...state, row, counters }, 'trail', without(state.trail, row)), 'redo', redo)
  return { state: back, triggered: [], grids }
}

function setColumn(state: TrackerState, column: number, offset: number | undefined): ReduceResult {
  if (!Number.isInteger(column)) return unchanged(state)
  const stitch = Math.min(state.totalStitches, Math.max(1, column))
  const current = state.stitchOffset ?? MIDDLE_OFFSET
  const place = offset === undefined || !Number.isFinite(offset) ? current : Math.min(1, Math.max(0, offset))
  if (stitch === state.stitch && place === current) return unchanged(state)
  return changed({ ...state, stitch, ...(place === current ? {} : { stitchOffset: place }) })
}

/**
 * « + » ou « − » sur un compteur. Ceux qui lui sont liés suivent, seulement s'il a bougé à vue ; le geste inverse, fait juste
 * après, ne défait que ceux qui avaient bougé (une règle terminée ou un compteur à 0 restent tels quels).
 */
function step(state: TrackerState, id: string, direction: 1 | -1): ReduceResult {
  const bump = (c: Counter): Counter => (direction === 1 ? bumpUp(c, state.row) : bumpDown(c, state.row))
  const target = state.counters.find((c) => c.id === id)
  if (!target || (direction === 1 && target.kind !== 'manual')) return unchanged(state)
  const group = linkedWith(state.counters, id)
  if (group.length < 2) return mapCounter(state, id, bump)

  const taps = state.taps ?? []
  const last = taps.at(-1)
  if (last && last.step !== direction && last.moved.includes(id)) {
    const counters = state.counters.map((c) => (last.moved.includes(c.id) ? bump(c) : c))
    return changed(withOptional({ ...state, counters }, 'taps', taps.slice(0, -1)))
  }

  const next = bump(target)
  if (next === target) return unchanged(state)
  if (reading(next, state.row) === reading(target, state.row)) return mapCounter(state, id, () => next)
  const members = new Set(group.map((c) => c.id))
  const moved: string[] = []
  const counters = state.counters.map((c) => {
    if (!members.has(c.id)) return c
    const bumped = c === target ? next : bump(c)
    if (reading(bumped, state.row) === reading(c, state.row)) return c
    moved.push(c.id)
    return bumped
  })
  const tap: LinkedTap = { step: direction, moved }
  return changed(withOptional({ ...state, counters }, 'taps', [...taps, tap].slice(-MAX_TAPS)))
}

function setCounterGrid(c: Counter, gridId: string | null): Counter {
  if (c.kind === 'manual' || (c.gridId ?? null) === gridId) return c
  if (gridId !== null) return { ...c, gridId }
  const free = { ...c }
  delete (free as { gridId?: string }).gridId
  return free
}

/** Le résultat d'un changement dans les compteurs, qui fait oublier les mémoires devenues fausses. */
const forgetting = (result: ReduceResult, before: TrackerState, ...keys: readonly ('redo' | 'taps')[]): ReduceResult =>
  result.state === before ? result : changed(forget(result.state, ...keys))

/**
 * Cœur du suivi : `(état, événement) → (nouvel état, rappels déclenchés)`. Pur, sans horloge ni stockage.
 * Les rappels sont dérivés du rang courant, jamais stockés ; PREV_ROW est l'inverse exact de NEXT_ROW.
 */
export function reduce(state: TrackerState, event: TrackerEvent): ReduceResult {
  switch (event.type) {
    case 'NEXT_ROW':
      return nextRow(state, event.grids ?? [])
    case 'PREV_ROW':
      return previousRow(state, event.grids ?? [], event.stuck ?? [])
    case 'SET_COLUMN':
      return setColumn(state, event.stitch, event.offset)
    case 'INCREMENT':
      return step(state, event.id, 1)
    case 'DECREMENT':
      return step(state, event.id, -1)
    case 'RESET':
      return forgetting(
        mapCounter(state, event.id, (c) => {
          if (c.kind === 'manual') return c.value === 0 ? c : { ...c, value: 0 }
          return c.startRow === state.row ? c : { ...c, startRow: state.row }
        }),
        state,
        'taps',
      )
    case 'ADD_COUNTER':
      return state.counters.some((c) => c.id === event.counter.id)
        ? unchanged(state)
        : changed(forget({ ...state, counters: [...state.counters, event.counter] }, 'redo'))
    case 'RENAME_COUNTER': {
      const name = event.name.trim()
      return mapCounter(state, event.id, (c) => (name === '' || name === c.name ? c : { ...c, name }))
    }
    case 'REMOVE_COUNTER':
      return state.counters.some((c) => c.id === event.id)
        ? changed(forget({ ...state, counters: pruneLinks(state.counters.filter((c) => c.id !== event.id)) }, 'redo', 'taps'))
        : unchanged(state)
    case 'LINK_COUNTERS': {
      const counters = linkItems(state.counters, event.id, event.other, event.linked)
      return counters === state.counters ? unchanged(state) : changed(forget({ ...state, counters }, 'redo', 'taps'))
    }
    case 'SET_COUNTER_GRID':
      return forgetting(mapCounter(state, event.id, (c) => setCounterGrid(c, event.gridId)), state, 'redo')
  }
}
