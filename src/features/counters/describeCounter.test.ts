import { describe, expect, it } from 'vitest'
import { makeFollowCounter, makeManualCounter, makeRuleCounter } from '../../domain/counters'
import { describeCounter, dueReminders, reminderKey } from './describeCounter'

describe('describeCounter', () => {
  it('compteur manuel : sa valeur, avec − et ＋', () => {
    const counter = { ...makeManualCounter({ id: 'a', name: 'Torsades', startRow: 1 }), value: 3 }
    expect(describeCounter(counter, 10)).toEqual({ value: '3', info: null, due: false, adjustable: true, summary: 'Compteur manuel' })
  })

  it('compteur lié au rang : rangs écoulés depuis sa création', () => {
    const counter = makeFollowCounter({ id: 'b', name: 'Rangs de côtes', startRow: 4 })
    expect(describeCounter(counter, 9)).toMatchObject({ value: '5', info: '⛓ lié au rang', adjustable: false, summary: 'Suit le rang' })
  })

  it('compteur en boucle : position dans la boucle et numéro de répétition', () => {
    const counter = makeFollowCounter({ id: 'c', name: 'Motif', every: 8, startRow: 1 })
    expect(describeCounter(counter, 1)).toMatchObject({ value: '0', outOf: '8', info: '↻ rép. 1', summary: 'Suit le rang, boucle de 8' })
    expect(describeCounter(counter, 10)).toMatchObject({ value: '1', outOf: '8', info: '↻ rép. 2' })
  })

  it('règle : répétitions faites, prochain rang et distance', () => {
    const counter = makeRuleCounter({ id: 'd', name: 'Diminuer', every: 6, times: 5, startRow: 1 })
    expect(describeCounter(counter, 3)).toMatchObject({ value: '0', outOf: '5', info: '→ rang 7 (dans 4)', due: false })
    expect(describeCounter(counter, 7)).toMatchObject({ value: '1', outOf: '5', info: 'À FAIRE maintenant', due: true })
    expect(describeCounter(counter, 8).info).toBe('→ rang 13 (dans 5)')
  })

  it('règle terminée', () => {
    const counter = makeRuleCounter({ id: 'e', name: 'Diminuer', every: 2, times: 2, startRow: 1 })
    expect(describeCounter(counter, 20)).toMatchObject({ value: '2', outOf: '2', info: '✓ terminé', due: false })
    expect(describeCounter(counter, 20).summary).toBe('Rappel tous les 2 rangs, 2 fois')
  })

  it("une règle déjà acquittée sur ce rang n'est plus « à faire »", () => {
    const counter = makeRuleCounter({ id: 'f', name: 'Diminuer', every: 6, times: 5, startRow: 1 })
    const dismissed = new Set([reminderKey(counter.id, 7)])
    expect(describeCounter(counter, 7, dismissed)).toMatchObject({ due: false, info: '→ rang 13 (dans 6)' })
  })
})

describe('dueReminders', () => {
  const rule = makeRuleCounter({ id: 'r', name: 'Diminuer', every: 6, times: 5, startRow: 1 })
  const other = makeRuleCounter({ id: 's', name: 'Augmenter', every: 3, times: 2, startRow: 1 })
  const manual = makeManualCounter({ id: 'm', name: 'Manuel', startRow: 1 })

  it('liste les règles qui tombent sur le rang, avec leur occurrence', () => {
    expect(dueReminders([manual, rule, other], 4)).toEqual([{ id: 's', name: 'Augmenter', occurrence: 1, of: 2 }])
    // rang 7 : 6 rangs écoulés = 1 × 6 et 2 × 3, les deux règles tombent
    expect(dueReminders([manual, rule, other], 7)).toEqual([
      { id: 'r', name: 'Diminuer', occurrence: 1, of: 5 },
      { id: 's', name: 'Augmenter', occurrence: 2, of: 2 },
    ])
  })

  it('combine plusieurs règles sur le même rang', () => {
    const both = makeRuleCounter({ id: 't', name: 'Troisième', every: 6, times: 2, startRow: 1 })
    expect(dueReminders([rule, both], 13).map((r) => r.id)).toEqual(['r', 't'])
  })

  it('ignore les rappels acquittés et les compteurs non-règles', () => {
    expect(dueReminders([manual, rule], 7, new Set([reminderKey('r', 7)]))).toEqual([])
    expect(dueReminders([manual], 7)).toEqual([])
  })

  it('ne rappelle rien pour un compteur que ce rang n’a pas fait avancer (tricoté sur une autre grille)', () => {
    expect(dueReminders([rule], 7, new Set(), () => false)).toEqual([])
  })

  it("reminderKey distingue le compteur et le rang", () => {
    expect(reminderKey('r', 7)).not.toBe(reminderKey('r', 8))
    expect(reminderKey('r', 7)).not.toBe(reminderKey('s', 7))
  })
})
