import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { followValue, makeFollowCounter, makeManualCounter, makeRuleCounter, ruleDone, ruleNext } from './counters'
import { createTracker, reduce } from './reducer'
import type { FollowCounter, RuleCounter, TrackerState } from './types'

const base = (over: Partial<TrackerState> = {}): TrackerState => ({
  ...createTracker({ totalRows: 48, totalStitches: 40 }),
  counters: [
    makeFollowCounter({ id: 'total', name: 'Rang total' }),
    makeFollowCounter({ id: 'motif', name: 'Motif', every: 8 }),
    makeRuleCounter({ id: 'dim', name: 'Diminuer', every: 6, times: 5 }),
    makeManualCounter({ id: 'm', name: 'Mailles' }),
  ],
  ...over,
})

describe('createTracker', () => {
  it('starts on row 1, stitch 1 with no counters', () => {
    expect(createTracker({ totalRows: 10, totalStitches: 5 })).toEqual({ row: 1, stitch: 1, totalRows: 10, totalStitches: 5, counters: [] })
  })
  it('has no last row when the total is left out (open-ended pattern)', () => {
    const tracker = createTracker({ totalStitches: 5 })
    expect(tracker).toEqual({ row: 1, stitch: 1, totalStitches: 5, counters: [] })
    expect('totalRows' in tracker).toBe(false)
  })
  it('rejects empty charts', () => {
    expect(() => createTracker({ totalRows: 0, totalStitches: 5 })).toThrow(RangeError)
    expect(() => createTracker({ totalRows: 5, totalStitches: 0 })).toThrow(RangeError)
  })
})

describe('NEXT_ROW / PREV_ROW', () => {
  it('never stops on a last row when there is no total', () => {
    const open: TrackerState = createTracker({ totalStitches: 1 })
    const far = { ...open, row: 5000 }
    expect(reduce(far, { type: 'NEXT_ROW' }).state.row).toBe(5001)
    expect(reduce(reduce(far, { type: 'NEXT_ROW' }).state, { type: 'PREV_ROW' }).state).toEqual(far)
  })

  it('moves the row pointer and keeps the marked column', () => {
    const s = base({ stitch: 12 })
    const { state } = reduce(s, { type: 'NEXT_ROW' })
    expect(state.row).toBe(2)
    expect(state.stitch).toBe(12)
    expect(reduce(state, { type: 'PREV_ROW' }).state.row).toBe(1)
  })

  it('reports the rule counters that trigger on the new row', () => {
    const s = base({ row: 5 })
    const { state, triggered } = reduce(s, { type: 'NEXT_ROW' })
    expect(state.row).toBe(6)
    expect(triggered).toEqual([{ counterId: 'dim', name: 'Diminuer', row: 6, occurrence: 1, of: 5 }])
  })

  it('does not trigger anything when going back', () => {
    const { triggered } = reduce(base({ row: 7 }), { type: 'PREV_ROW' })
    expect(triggered).toEqual([])
  })

  it('is a no-op (same reference) on the first and last rows', () => {
    const first = base()
    expect(reduce(first, { type: 'PREV_ROW' })).toEqual({ state: first, triggered: [] })
    expect(reduce(first, { type: 'PREV_ROW' }).state).toBe(first)
    const last = base({ row: 48 })
    expect(reduce(last, { type: 'NEXT_ROW' }).state).toBe(last)
  })

  it('property: NEXT_ROW then PREV_ROW is the identity (never undo knitting)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 47 }), fc.integer({ min: 1, max: 40 }), (row, stitch) => {
        const s = base({ row, stitch })
        const back = reduce(reduce(s, { type: 'NEXT_ROW' }).state, { type: 'PREV_ROW' }).state
        expect(back).toEqual(s)
      }),
    )
  })
})

describe('SET_COLUMN', () => {
  it('moves the marked column and clamps to the chart width', () => {
    expect(reduce(base(), { type: 'SET_COLUMN', stitch: 17 }).state.stitch).toBe(17)
    expect(reduce(base(), { type: 'SET_COLUMN', stitch: 0 }).state.stitch).toBe(1)
    expect(reduce(base(), { type: 'SET_COLUMN', stitch: 999 }).state.stitch).toBe(40)
  })
  it('ignores non-integers', () => {
    const s = base()
    expect(reduce(s, { type: 'SET_COLUMN', stitch: Number.NaN }).state).toBe(s)
  })
  it('returns the same state when the column does not change', () => {
    const s = base({ stitch: 9 })
    expect(reduce(s, { type: 'SET_COLUMN', stitch: 9 }).state).toBe(s)
  })
})

describe('manual counters', () => {
  it('increments, decrements and never goes below zero', () => {
    let s = base()
    s = reduce(s, { type: 'INCREMENT', id: 'm' }).state
    s = reduce(s, { type: 'INCREMENT', id: 'm' }).state
    expect(s.counters.find((c) => c.id === 'm')).toMatchObject({ value: 2 })
    s = reduce(reduce(reduce(s, { type: 'DECREMENT', id: 'm' }).state, { type: 'DECREMENT', id: 'm' }).state, { type: 'DECREMENT', id: 'm' }).state
    expect(s.counters.find((c) => c.id === 'm')).toMatchObject({ value: 0 })
  })
  it('ignores unknown ids, and increments of counters that follow the row', () => {
    const s = base()
    expect(reduce(s, { type: 'INCREMENT', id: 'nope' }).state).toBe(s)
    expect(reduce(s, { type: 'INCREMENT', id: 'total' }).state).toBe(s)
  })
  it('does not mutate the previous state', () => {
    const s = base()
    const snapshot = structuredClone(s)
    reduce(s, { type: 'INCREMENT', id: 'm' })
    expect(s).toEqual(snapshot)
  })
})

describe('RESET', () => {
  it('puts a manual counter back to zero', () => {
    let s = reduce(base(), { type: 'INCREMENT', id: 'm' }).state
    s = reduce(s, { type: 'RESET', id: 'm' }).state
    expect(s.counters.find((c) => c.id === 'm')).toMatchObject({ value: 0 })
  })
  it('restarts a follow/rule counter from the current row', () => {
    const s = reduce(base({ row: 20 }), { type: 'RESET', id: 'dim' }).state
    expect(s.counters.find((c) => c.id === 'dim')).toMatchObject({ startRow: 20 })
  })
  it('ignores unknown ids', () => {
    const s = base()
    expect(reduce(s, { type: 'RESET', id: 'nope' }).state).toBe(s)
  })
})

describe('counter management', () => {
  it('adds, renames and removes counters', () => {
    let s = base()
    s = reduce(s, { type: 'ADD_COUNTER', counter: makeManualCounter({ id: 'n', name: 'Nouveau' }) }).state
    expect(s.counters.map((c) => c.id)).toContain('n')
    s = reduce(s, { type: 'RENAME_COUNTER', id: 'n', name: '  Torsades ' }).state
    expect(s.counters.find((c) => c.id === 'n')?.name).toBe('Torsades')
    s = reduce(s, { type: 'REMOVE_COUNTER', id: 'n' }).state
    expect(s.counters.map((c) => c.id)).not.toContain('n')
  })
  it('keeps the old name when renaming to an empty string, ignores unknown ids and duplicate ids', () => {
    const s = base()
    expect(reduce(s, { type: 'RENAME_COUNTER', id: 'm', name: '   ' }).state).toBe(s)
    expect(reduce(s, { type: 'RENAME_COUNTER', id: 'nope', name: 'x' }).state).toBe(s)
    expect(reduce(s, { type: 'REMOVE_COUNTER', id: 'nope' }).state).toBe(s)
    expect(reduce(s, { type: 'ADD_COUNTER', counter: makeManualCounter({ id: 'm', name: 'Doublon' }) }).state).toBe(s)
  })
})

describe('no-op edge cases keep the same reference', () => {
  it('DECREMENT at zero, RESET when already reset, RENAME to the same name', () => {
    const s = base()
    expect(reduce(s, { type: 'DECREMENT', id: 'm' }).state).toBe(s)
    expect(reduce(s, { type: 'RESET', id: 'm' }).state).toBe(s)
    const atStart = base({ row: 1, counters: [makeRuleCounter({ id: 'r', name: 'R', every: 2, times: 2, startRow: 1 })] })
    expect(reduce(atStart, { type: 'RESET', id: 'r' }).state).toBe(atStart)
    expect(reduce(s, { type: 'RENAME_COUNTER', id: 'm', name: 'Mailles' }).state).toBe(s)
  })
})


describe('retirer 1 sur un compteur lié au rang ou à une règle', () => {
  const follow = makeFollowCounter({ id: 'f', name: 'Côtes', startRow: 2 })
  const loop = makeFollowCounter({ id: 'l', name: 'Motif', every: 4, startRow: 1 })
  const rule = makeRuleCounter({ id: 'r', name: 'Diminuer', every: 6, times: 5, startRow: 1 })
  const at = (row: number) => base({ row, totalRows: 100, counters: [follow, loop, rule] })

  it('un compteur lié au rang perd un rang écoulé : sa valeur baisse de 1', () => {
    const s = reduce(at(10), { type: 'DECREMENT', id: 'f' }).state
    expect(followValue(s.counters.find((c) => c.id === 'f') as FollowCounter, 10)).toBe(7)
  })

  it('une boucle recule d’une position', () => {
    const s = reduce(at(7), { type: 'DECREMENT', id: 'l' }).state
    expect(followValue(s.counters.find((c) => c.id === 'l') as FollowCounter, 7)).toBe(1)
  })

  it('une règle perd une répétition faite, sans changer ses rangs de rappel', () => {
    const s = reduce(at(14), { type: 'DECREMENT', id: 'r' }).state
    const after = s.counters.find((c) => c.id === 'r') as RuleCounter
    expect(ruleDone(after, 14)).toBe(1)
    expect(ruleNext(after, 14)).toBe(ruleNext(rule, 14))
  })

  it('ne descend pas sous zéro : rien à retirer au départ', () => {
    const start = at(1)
    expect(reduce(start, { type: 'DECREMENT', id: 'f' }).state).toBe(start)
    expect(reduce(start, { type: 'DECREMENT', id: 'l' }).state).toBe(start)
    expect(reduce(start, { type: 'DECREMENT', id: 'r' }).state).toBe(start)
  })

  it('ne change pas l’état précédent, et ne fait toujours pas monter un compteur lié', () => {
    const s = at(10)
    const snapshot = structuredClone(s)
    reduce(s, { type: 'DECREMENT', id: 'f' })
    expect(s).toEqual(snapshot)
    expect(reduce(s, { type: 'INCREMENT', id: 'f' }).state).toBe(s)
  })
})
