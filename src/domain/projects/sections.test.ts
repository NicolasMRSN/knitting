import { describe, expect, it } from 'vitest'
import { createSection, locateSection, MAX_TOTAL_ROWS, totalRowsOf, type Section } from './sections'

const hem: Section = { id: 'a', name: 'Bas devant', rows: 20 }
const body: Section = { id: 'b', name: 'Corps', rows: 100 }
const sleeve: Section = { id: 'c', name: 'Manche', rows: 60 }

describe('createSection', () => {
  it('nettoie le nom et en propose un par défaut', () => {
    expect(createSection({ id: 'a', name: '  Col ', rows: 10 }).name).toBe('Col')
    expect(createSection({ id: 'a', name: '   ', rows: 10 }).name).toBe('Section')
  })

  it('refuse un identifiant vide', () => {
    expect(() => createSection({ id: '', name: 'x', rows: 1 })).toThrow(RangeError)
  })

  it.each([0, -3, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('refuse %s rangs', (rows) => {
    expect(() => createSection({ id: 'a', name: 'x', rows })).toThrow(RangeError)
  })
})

describe('totalRowsOf', () => {
  it('additionne les rangs de toutes les sections', () => {
    expect(totalRowsOf([hem, body, sleeve])).toBe(180)
  })

  it('vaut 0 sans section', () => {
    expect(totalRowsOf([])).toBe(0)
  })
})

describe('locateSection', () => {
  const sections = [hem, body, sleeve]

  it('trouve la section d’un rang et sa position dans la section', () => {
    expect(locateSection(sections, 1)).toEqual({ section: hem, index: 0, rowInSection: 1 })
    expect(locateSection(sections, 20)).toEqual({ section: hem, index: 0, rowInSection: 20 })
  })

  it('passe à la section suivante juste après son dernier rang', () => {
    expect(locateSection(sections, 21)).toEqual({ section: body, index: 1, rowInSection: 1 })
    expect(locateSection(sections, 120)).toEqual({ section: body, index: 1, rowInSection: 100 })
    expect(locateSection(sections, 121)).toEqual({ section: sleeve, index: 2, rowInSection: 1 })
  })

  it('reste sur la dernière section au dernier rang', () => {
    expect(locateSection(sections, 180)).toEqual({ section: sleeve, index: 2, rowInSection: 60 })
  })

  it('ne trouve rien hors du patron ni sans section', () => {
    expect(locateSection(sections, 0)).toBeUndefined()
    expect(locateSection(sections, 181)).toBeUndefined()
    expect(locateSection(sections, 1.5)).toBeUndefined()
    expect(locateSection([], 1)).toBeUndefined()
  })
})

describe('MAX_TOTAL_ROWS', () => {
  it('refuse une section plus longue que le plus long patron acceptable', () => {
    expect(createSection({ id: 'a', name: 'x', rows: MAX_TOTAL_ROWS }).rows).toBe(MAX_TOTAL_ROWS)
    expect(() => createSection({ id: 'a', name: 'x', rows: MAX_TOTAL_ROWS + 1 })).toThrow(RangeError)
  })
})
