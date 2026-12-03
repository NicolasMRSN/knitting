import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  followValue,
  loopRepeat,
  loopValue,
  makeFollowCounter,
  makeManualCounter,
  makeRuleCounter,
  ruleDone,
  ruleDue,
  ruleNext,
} from './counters'

const rule = (every: number, times: number, startRow = 0) => makeRuleCounter({ id: 'r', name: 'Diminuer', every, times, startRow })
const loop = (every: number, startRow = 0) => makeFollowCounter({ id: 'l', name: 'Motif', every, startRow })

describe('makeRuleCounter / makeFollowCounter / makeManualCounter', () => {
  it('rejects non-integer or non-positive parameters', () => {
    expect(() => rule(0, 3)).toThrow(RangeError)
    expect(() => rule(2.5, 3)).toThrow(RangeError)
    expect(() => rule(2, 0)).toThrow(RangeError)
    expect(() => loop(0)).toThrow(RangeError)
    expect(() => makeRuleCounter({ id: 'r', name: 'x', every: 2, times: 2, startRow: -1 })).toThrow(RangeError)
  })

  it('trims names and falls back to a default when empty', () => {
    expect(makeManualCounter({ id: 'm', name: '  Rangs lisière  ' }).name).toBe('Rangs lisière')
    expect(makeManualCounter({ id: 'm', name: '   ' }).name).toBe('Compteur')
  })

  it('creates a manual counter at zero and a follow counter without loop by default', () => {
    expect(makeManualCounter({ id: 'm', name: 'Mailles' }).value).toBe(0)
    expect(makeFollowCounter({ id: 'f', name: 'Rang total' })).toEqual({ id: 'f', name: 'Rang total', kind: 'follow', startRow: 0 })
  })
})

describe('rule counters ("tous les N rangs, K fois")', () => {
  it('counts completed repetitions from the row the counter was created on', () => {
    const c = rule(4, 3, 10)
    expect([10, 13, 14, 17, 18, 22, 30].map((r) => ruleDone(c, r))).toEqual([0, 0, 1, 1, 2, 3, 3])
  })

  it('announces the next trigger row, then null once finished', () => {
    const c = rule(6, 2)
    expect(ruleNext(c, 0)).toBe(6)
    expect(ruleNext(c, 6)).toBe(12)
    expect(ruleNext(c, 12)).toBeNull()
    expect(ruleNext(c, 99)).toBeNull()
  })

  it('is due exactly on multiples of N within the K repetitions', () => {
    const c = rule(3, 2, 5)
    const due = Array.from({ length: 30 }, (_, row) => row).filter((r) => ruleDue(c, r))
    expect(due).toEqual([8, 11])
  })

  it('is never due before or on its start row', () => {
    expect(ruleDue(rule(1, 5, 7), 7)).toBe(false)
    expect(ruleDue(rule(1, 5, 7), 3)).toBe(false)
  })

  it('property: triggers exactly K times over the long run and done never decreases', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 0, max: 30 }), (every, times, start) => {
        const c = rule(every, times, start)
        const rows = Array.from({ length: start + every * (times + 2) + 1 }, (_, i) => i)
        expect(rows.filter((r) => ruleDue(c, r))).toHaveLength(times)
        const done = rows.map((r) => ruleDone(c, r))
        done.forEach((d, i) => i > 0 && expect(d).toBeGreaterThanOrEqual(done[i - 1] ?? 0))
        expect(done.at(-1)).toBe(times)
      }),
    )
  })
})

describe('follow counters (loop of N rows, repeat count)', () => {
  it('cycles 1..N and increments the repeat after each full loop', () => {
    const c = loop(8)
    expect([0, 1, 7, 8, 9, 14, 16, 17].map((r) => loopValue(c, r))).toEqual([0, 1, 7, 8, 1, 6, 8, 1])
    expect([0, 1, 8, 9, 16, 17].map((r) => loopRepeat(c, r))).toEqual([1, 1, 1, 2, 2, 3])
  })

  it('property: (repeat - 1) * N + value reconstructs the row offset', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), fc.integer({ min: 0, max: 40 }), fc.integer({ min: 1, max: 300 }), (every, start, offset) => {
        const c = loop(every, start)
        const row = start + offset
        expect((loopRepeat(c, row) - 1) * every + loopValue(c, row)).toBe(offset)
        expect(loopValue(c, row)).toBeGreaterThanOrEqual(1)
        expect(loopValue(c, row)).toBeLessThanOrEqual(every)
      }),
    )
  })

  it('without a loop, simply follows the row offset and never goes negative', () => {
    const c = makeFollowCounter({ id: 'f', name: 'Rang total', startRow: 4 })
    expect([2, 4, 5, 20].map((r) => followValue(c, r))).toEqual([0, 0, 1, 16])
  })

  it('with a loop, shows the position in the loop', () => {
    const c = makeFollowCounter({ id: 'f', name: 'Motif', every: 4 })
    expect([0, 3, 4, 5].map((r) => followValue(c, r))).toEqual([0, 3, 4, 1])
  })
})
