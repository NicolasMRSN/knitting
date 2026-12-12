import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { followValue, makeFollowCounter, makeManualCounter, makeRuleCounter, ruleDone } from './counters'
import { createTracker, MAX_TRAIL_ROWS, reduce } from './reducer'
import { advancedOn } from './trail'
import type { Counter, TrackerEvent, TrackerState } from './types'

const apply = (state: TrackerState, ...events: TrackerEvent[]): TrackerState => events.reduce((current, event) => reduce(current, event).state, state)
const find = <T extends Counter>(state: TrackerState, id: string): T => state.counters.find((counter) => counter.id === id) as T
const shown = (state: TrackerState, id: string): number => {
  const counter = find(state, id)
  if (counter.kind === 'manual') return counter.value
  return counter.kind === 'follow' ? followValue(counter, state.row) : ruleDone(counter, state.row)
}
const next = (...grids: string[]): TrackerEvent => ({ type: 'NEXT_ROW', grids })
const prev = (...grids: string[]): TrackerEvent => ({ type: 'PREV_ROW', grids })
const link = (id: string, other: string, linked = true): TrackerEvent => ({ type: 'LINK_COUNTERS', id, other, linked })

/** La place du tricot, sans les mémoires qui servent à défaire et refaire. */
const place = (state: TrackerState): TrackerState => {
  const copy = { ...state }
  delete (copy as { redo?: unknown }).redo
  return copy
}

const at = (row: number, counters: Counter[]): TrackerState => ({ ...createTracker({ totalStitches: 10 }), row, counters })

describe('compteur lié à une grille : il ne compte que les rangs tricotés dessus', () => {
  const state = at(1, [
    { ...makeFollowCounter({ id: 'all', name: 'Tous', startRow: 1 }) },
    { ...makeFollowCounter({ id: 'torsade', name: 'Torsade', startRow: 1 }), gridId: 'g2' },
    { ...makeRuleCounter({ id: 'dim', name: 'Diminuer', every: 2, times: 3, startRow: 1 }), gridId: 'g2' },
  ])

  it('avance avec sa grille, reste sur place sinon', () => {
    const after = apply(state, next('g1'), next('g1'), next('g2'))
    expect(after.row).toBe(4)
    expect(shown(after, 'all')).toBe(3)
    expect(shown(after, 'torsade')).toBe(1)
    expect(shown(after, 'dim')).toBe(0)
  })

  it('une règle ne sonne que sur un rang de sa grille', () => {
    const twice = apply(state, next('g2'))
    expect(reduce(twice, next('g2')).triggered).toMatchObject([{ counterId: 'dim', occurrence: 1 }])
    const elsewhere = reduce(apply(twice, next('g2')), next('g1'))
    expect(elsewhere.triggered).toEqual([])
    expect(advancedOn(find(elsewhere.state, 'dim'), elsewhere.state)).toBe(false)
    expect(advancedOn(find(elsewhere.state, 'all'), elsewhere.state)).toBe(true)
  })

  it('« − » défait exactement le dernier rang, même si l’on a changé de grille entre-temps', () => {
    const after = apply(state, next('g2'), next('g1'))
    expect(place(apply(after, prev('g2'), prev('g1')))).toEqual(state)
  })

  it('dit quelles grilles le rang fait avancer ou reculer', () => {
    const forward = reduce(state, next('g1', 'g2'))
    expect(forward.grids).toEqual(['g1', 'g2'])
    expect(reduce(forward.state, prev('g3')).grids).toEqual(['g1', 'g2'])
  })

  it('sans journal pour ce rang (projet d’avant), « − » agit sur les grilles données', () => {
    const old = at(5, [{ ...makeFollowCounter({ id: 'torsade', name: 'Torsade', startRow: 1 }), gridId: 'g2' }])
    const back = reduce(old, prev('g2'))
    expect(back.grids).toEqual(['g2'])
    expect(shown(back.state, 'torsade')).toBe(3)
  })
})

describe('compteurs liés entre eux', () => {
  const state = at(1, [
    makeFollowCounter({ id: 'rangs', name: 'Rangs', startRow: 1 }),
    makeManualCounter({ id: 'droite', name: 'Droite' }),
    makeManualCounter({ id: 'gauche', name: 'Gauche' }),
    makeRuleCounter({ id: 'dim', name: 'Diminuer', every: 3, times: 2, startRow: 1 }),
  ])

  it('＋ sur l’un fait monter les autres, − les fait descendre', () => {
    const linked = apply(state, link('droite', 'gauche'))
    const up = apply(linked, { type: 'INCREMENT', id: 'droite' })
    expect([shown(up, 'droite'), shown(up, 'gauche'), shown(up, 'rangs')]).toEqual([1, 1, 0])
    const down = apply(up, { type: 'DECREMENT', id: 'gauche' })
    expect([shown(down, 'droite'), shown(down, 'gauche')]).toEqual([0, 0])
  })

  it('un rang fait avancer d’un seul cran tout le groupe', () => {
    const linked = apply(state, link('rangs', 'droite'), link('droite', 'gauche'))
    const after = apply(linked, next(), next())
    expect([shown(after, 'rangs'), shown(after, 'droite'), shown(after, 'gauche')]).toEqual([2, 2, 2])
    expect(place(apply(after, prev(), prev()))).toEqual(linked)
  })

  it('une règle entraîne les autres quand sa répétition se termine, pas avant', () => {
    const linked = apply(state, link('dim', 'droite'))
    const two = apply(linked, next(), next())
    expect(shown(two, 'droite')).toBe(0)
    const three = apply(two, next())
    expect([shown(three, 'dim'), shown(three, 'droite')]).toEqual([1, 1])
    expect(place(apply(three, prev(), prev(), prev()))).toEqual(linked)
  })

  it('une règle poussée par un autre ne dépasse jamais son nombre de fois', () => {
    const linked = apply(state, link('dim', 'droite'))
    const inc: TrackerEvent = { type: 'INCREMENT', id: 'droite' }
    const after = apply(linked, inc, inc, inc)
    expect([shown(after, 'droite'), shown(after, 'dim')]).toEqual([3, 2])
  })

  it('une règle pas encore commencée n’est pas entraînée vers le bas', () => {
    const linked = apply(state, link('dim', 'droite'), { type: 'INCREMENT', id: 'droite' })
    const down = apply(linked, { type: 'DECREMENT', id: 'droite' }, { type: 'DECREMENT', id: 'droite' })
    expect([shown(down, 'droite'), shown(down, 'dim')]).toEqual([0, 0])
  })

  it('un rang n’ajoute rien à une règle terminée qu’un autre entraîne, et se défait quand même', () => {
    const done = apply(
      at(1, [
        makeFollowCounter({ id: 'rangs', name: 'Rangs', startRow: 1 }),
        makeRuleCounter({ id: 'fini', name: 'Fini', every: 1, times: 1, startRow: 0 }),
      ]),
      link('rangs', 'fini'),
    )
    const after = apply(done, next())
    expect(ruleDone(find(after, 'fini'), after.row)).toBe(1)
    expect(place(apply(after, prev()))).toEqual(done)
    expect(apply(done, link('rangs', 'fini'))).toBe(done)
  })

  it('une règle qui sonne entraîne aussi un compteur de rangs resté sur une autre grille', () => {
    const tied = apply(
      at(1, [
        makeRuleCounter({ id: 'dim', name: 'Diminuer', every: 1, times: 5, startRow: 1 }),
        { ...makeFollowCounter({ id: 'motif', name: 'Motif', startRow: 1 }), gridId: 'g2' },
      ]),
      link('dim', 'motif'),
    )
    const after = apply(tied, next('g1'))
    expect(shown(after, 'motif')).toBe(shown(tied, 'motif') + 1)
    expect(place(apply(after, prev()))).toEqual(tied)
  })

  it('supprimer un compteur du groupe laisse les autres, ou défait un groupe d’un seul', () => {
    const linked = apply(state, link('droite', 'gauche'))
    const removed = apply(linked, { type: 'REMOVE_COUNTER', id: 'droite' })
    expect(find(removed, 'gauche').link).toBeUndefined()
  })

  it('rattache un compteur à une grille, ou le rend à tout le projet ; un compteur à la main n’en a pas', () => {
    const tied = apply(state, { type: 'SET_COUNTER_GRID', id: 'rangs', gridId: 'g1' })
    expect(find(tied, 'rangs')).toMatchObject({ gridId: 'g1' })
    expect(apply(tied, { type: 'SET_COUNTER_GRID', id: 'rangs', gridId: null })).toEqual(state)
    expect(apply(state, { type: 'SET_COUNTER_GRID', id: 'droite', gridId: 'g1' })).toBe(state)
    expect(apply(state, { type: 'SET_COUNTER_GRID', id: 'rangs', gridId: null })).toBe(state)
  })

  it('rang suivant puis rang précédent rend toujours l’état de départ', () => {
    const grids = fc.subarray(['g1', 'g2'])
    const linked = apply(
      { ...state, counters: [...state.counters, { ...makeFollowCounter({ id: 'motif', name: 'Motif', every: 4, startRow: 1 }), gridId: 'g2' }] },
      link('motif', 'gauche'),
      link('dim', 'droite'),
    )
    fc.assert(
      fc.property(fc.array(grids, { maxLength: 12 }), (rows) => {
        const forward = rows.reduce((current, ids) => apply(current, next(...ids)), linked)
        const back = rows.reduce((current) => apply(current, prev()), forward)
        expect(place(back)).toEqual(linked)
      }),
    )
  })
})

describe('défaire puis refaire : on retombe exactement où l’on était', () => {
  const rows = makeFollowCounter({ id: 'rangs', name: 'Rangs', startRow: 1 })
  const manual = { ...makeManualCounter({ id: 'manuel', name: 'Manuel' }), value: 3 }

  it('un rang tricoté avant le lien ne fait pas reculer le compteur lié', () => {
    const knitted = apply(at(1, [rows, manual]), next(), next(), next())
    const back = apply(knitted, link('rangs', 'manuel'), prev())
    expect(shown(back, 'manuel')).toBe(3)
    expect(shown(apply(back, next()), 'manuel')).toBe(3)
  })

  it('une grille ajoutée en cours de route ne gagne pas de rang avec « − » puis « + »', () => {
    const state = at(10, [])
    const back = reduce(state, { type: 'PREV_ROW', grids: ['g'], stuck: ['g'] })
    expect(back.grids).toEqual([])
    expect(reduce(back.state, next('g')).grids).toEqual([])
  })

  it('après un changement de grille, « + » avance la grille que l’on tricote maintenant', () => {
    const knitted = apply(at(1, []), next('g1'))
    expect(reduce(apply(knitted, prev('g1')), next('g2')).grids).toEqual(['g2'])
  })

  it('le lien posé après le rang ne change pas ce que « − » puis « + » refont', () => {
    const knitted = apply(at(1, [rows, manual]), next('g1'), link('rangs', 'manuel'))
    const again = apply(knitted, prev('g1'), next('g1'))
    expect(shown(again, 'manuel')).toBe(3)
  })

  it('changer la grille d’un compteur ne fausse pas « − »', () => {
    const knitted = apply(at(1, [rows]), next('g2'), { type: 'SET_COUNTER_GRID', id: 'rangs', gridId: 'g1' })
    expect(shown(apply(knitted, prev('g2')), 'rangs')).toBe(0)
  })

  it('un compteur libéré de sa grille ne perd pas un rang qu’il n’avait pas compté', () => {
    const tied = at(1, [{ ...rows, gridId: 'g1' }])
    const knitted = apply(tied, next('g1'), next('g2'), { type: 'SET_COUNTER_GRID', id: 'rangs', gridId: null })
    expect(shown(knitted, 'rangs')).toBe(1)
    expect(shown(apply(knitted, prev('g2')), 'rangs')).toBe(1)
  })

  it('un compteur créé entre « − » et « + » sur une autre grille ne compte pas le rang refait', () => {
    const back = apply(at(1, []), next('g1'), prev('g1'))
    const added = apply(back, { type: 'ADD_COUNTER', counter: { ...rows, gridId: 'g2' } }, next('g1'))
    expect(shown(added, 'rangs')).toBe(0)
  })

  it('après des rangs sur des grilles liées ou non, refaire les rangs défaits redonne la même place', () => {
    const state = apply(
      at(1, [
        makeFollowCounter({ id: 'rangs', name: 'Rangs', startRow: 1 }),
        { ...makeFollowCounter({ id: 'motif', name: 'Motif', every: 4, startRow: 1 }), gridId: 'g2' },
        makeRuleCounter({ id: 'dim', name: 'Diminuer', every: 2, times: 2, startRow: 1 }),
        makeManualCounter({ id: 'manuel', name: 'Manuel' }),
      ]),
      link('dim', 'manuel'),
    )
    fc.assert(
      fc.property(fc.array(fc.subarray(['g1', 'g2']), { minLength: 1, maxLength: 10 }), fc.integer({ min: 1, max: 10 }), (knit, wanted) => {
        const forward = knit.reduce((current, ids) => apply(current, next(...ids)), state)
        const undone = knit.slice(-Math.min(wanted, knit.length))
        const back = undone.reduceRight((current, ids) => apply(current, prev(...ids)), forward)
        const again = undone.reduce((current, ids) => apply(current, next(...ids)), back)
        expect(again).toEqual(forward)
      }),
    )
  })

  it('le journal garde les derniers rangs seulement', () => {
    const state = at(MAX_TRAIL_ROWS + 1, [])
    const full = { ...state, trail: { '1': { grids: ['g'], pushed: [], held: [] } } }
    expect(apply(full, next('g')).trail).not.toHaveProperty('1')
  })
})

describe('« ＋ » et « − » sur des compteurs liés : l’un défait exactement l’autre', () => {
  const manual = makeManualCounter({ id: 'm', name: 'Manuel' })
  const other = makeManualCounter({ id: 'n', name: 'Autre' })
  const rule = makeRuleCounter({ id: 'r', name: 'Règle', every: 4, times: 2, startRow: 1 })
  const inc: TrackerEvent = { type: 'INCREMENT', id: 'm' }
  const dec: TrackerEvent = { type: 'DECREMENT', id: 'm' }

  it('une règle terminée ne recule pas quand on corrige un « ＋ » qui ne l’avait pas fait monter', () => {
    const state = apply(at(10, [manual, rule]), link('m', 'r'))
    expect(shown(state, 'r')).toBe(2)
    const corrected = apply(state, inc, dec)
    expect([shown(corrected, 'm'), shown(corrected, 'r')]).toEqual([0, 2])
    expect(corrected).toEqual(state)
  })

  it('un compteur resté à 0 ne monte pas quand on corrige un « − »', () => {
    const state = apply(at(1, [{ ...manual, value: 3 }, other]), link('m', 'n'))
    const corrected = apply(state, dec, inc)
    expect([shown(corrected, 'm'), shown(corrected, 'n')]).toEqual([3, 0])
    expect(corrected).toEqual(state)
  })

  it('« − » sur une règle finie depuis longtemps n’entraîne personne', () => {
    const state = apply(at(30, [{ ...manual, value: 2 }, rule]), link('m', 'r'))
    const tapped = apply(state, { type: 'DECREMENT', id: 'r' })
    expect([shown(tapped, 'm'), shown(tapped, 'r')]).toEqual([2, 2])
  })

  it('« − » sur un autre membre du groupe défait le « ＋ » qu’on vient de faire', () => {
    const state = apply(at(1, [manual, other]), link('m', 'n'))
    expect(apply(state, inc, { type: 'DECREMENT', id: 'n' })).toEqual(state)
  })

  it('toute suite de « ＋ » se défait par autant de « − »', () => {
    const state = apply(at(6, [manual, other, rule]), link('m', 'r'), link('m', 'n'))
    fc.assert(
      fc.property(fc.array(fc.constantFrom('m', 'n'), { maxLength: 8 }), (ids) => {
        const up = ids.reduce((current, id) => apply(current, { type: 'INCREMENT', id }), state)
        const down = ids.reduceRight((current, id) => apply(current, { type: 'DECREMENT', id }), up)
        expect(down.counters.map((c) => shown(down, c.id))).toEqual(state.counters.map((c) => shown(state, c.id)))
      }),
    )
  })
})

describe('colonne : un curseur posé où l’on veut dans la colonne', () => {
  const state = createTracker({ totalStitches: 10 })

  it('garde sa place dans la case, et la conserve en changeant de colonne', () => {
    const placed = apply(state, { type: 'SET_COLUMN', stitch: 4, offset: 0.2 })
    expect(placed).toMatchObject({ stitch: 4, stitchOffset: 0.2 })
    expect(apply(placed, { type: 'SET_COLUMN', stitch: 5 })).toMatchObject({ stitch: 5, stitchOffset: 0.2 })
  })

  it('borne la place à la case et ignore un nombre illisible ou inchangé', () => {
    expect(apply(state, { type: 'SET_COLUMN', stitch: 2, offset: 3 }).stitchOffset).toBe(1)
    expect(apply(state, { type: 'SET_COLUMN', stitch: 1, offset: Number.NaN })).toBe(state)
    expect(apply(state, { type: 'SET_COLUMN', stitch: 1, offset: 0.5 })).toBe(state)
  })
})
