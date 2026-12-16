import { describe, expect, it } from 'vitest'
import {
  applyMagic,
  countMarker,
  countSymbol,
  overrideKey,
  removeMarker,
  resolveMarker,
  resolveRow,
  runs,
  toggleOverride,
  updateMarker,
  type Chart,
  type MagicMarker,
} from './markers'

// 3 rangs × 6 colonnes ; cells[row - 1][col - 1] (le rang 1 est en bas, comme dans le tableau)
//  rang 3 :  k k k k k k
//  rang 2 :  p p k k k k
//  rang 1 :  k o k o k k
const chart: Chart = {
  rows: 3,
  cols: 6,
  cells: [
    ['k', 'o', 'k', 'o', 'k', 'k'],
    ['p', 'p', 'k', 'k', 'k', 'k'],
    ['k', 'k', 'k', 'k', 'k', 'k'],
  ],
}

const knit: MagicMarker = { id: 'm1', name: 'Endroit', color: '#bcdcff', symbolId: 'k' }
const yarnOver: MagicMarker = { id: 'm2', name: 'Jetés', color: '#ffc08a', symbolId: 'o' }

describe('resolveMarker', () => {
  it('prend le marqueur qui porte le symbole de la case', () => {
    expect(resolveMarker(chart, [knit, yarnOver], {}, 1, 1)).toBe('m1')
    expect(resolveMarker(chart, [knit, yarnOver], {}, 1, 2)).toBe('m2')
  })

  it('renvoie null quand aucun marqueur ne porte le symbole', () => {
    expect(resolveMarker(chart, [knit], {}, 2, 1)).toBeNull()
  })

  it('prend le premier marqueur quand deux visent le même symbole', () => {
    const twin: MagicMarker = { ...knit, id: 'm9' }
    expect(resolveMarker(chart, [knit, twin], {}, 1, 1)).toBe('m1')
  })

  it("la correction manuelle l'emporte, même pour retirer la couleur", () => {
    const overrides = { [overrideKey(1, 1)]: 'm2', [overrideKey(1, 3)]: null }
    expect(resolveMarker(chart, [knit, yarnOver], overrides, 1, 1)).toBe('m2')
    expect(resolveMarker(chart, [knit, yarnOver], overrides, 1, 3)).toBeNull()
  })

  it('refuse une case hors grille', () => {
    expect(() => resolveMarker(chart, [knit], {}, 0, 1)).toThrow(RangeError)
    expect(() => resolveMarker(chart, [knit], {}, 4, 1)).toThrow(RangeError)
    expect(() => resolveMarker(chart, [knit], {}, 1, 0)).toThrow(RangeError)
    expect(() => resolveMarker(chart, [knit], {}, 1, 7)).toThrow(RangeError)
  })
})

describe('resolveRow', () => {
  it('résout toutes les colonnes du rang', () => {
    expect(resolveRow(chart, [knit, yarnOver], {}, 1)).toEqual(['m1', 'm2', 'm1', 'm2', 'm1', 'm1'])
  })
})

describe('runs', () => {
  it('ne numérote que les suites de 4 cases ou plus', () => {
    expect(runs(['m1', 'm1', 'm1', 'm2', 'm2', 'm2', 'm2', 'm2'])).toEqual([
      { markerId: 'm2', start: 4, length: 5 },
    ])
  })

  it('ignore les cases sans marqueur', () => {
    expect(runs([null, null, null, null, 'm1', 'm1', 'm1', 'm1'])).toEqual([
      { markerId: 'm1', start: 5, length: 4 },
    ])
  })

  it('compte une suite qui touche le bord de droite', () => {
    expect(runs(['m1', 'm2', 'm2', 'm2', 'm2'])).toEqual([{ markerId: 'm2', start: 2, length: 4 }])
  })

  it('accepte un seuil personnalisé', () => {
    expect(runs(['m1', 'm1', 'm2'], 2)).toEqual([{ markerId: 'm1', start: 1, length: 2 }])
  })

  it('renvoie plusieurs suites dans un même rang', () => {
    expect(runs(['m1', 'm1', 'm1', 'm1', 'm2', 'm1', 'm1', 'm1', 'm1'])).toEqual([
      { markerId: 'm1', start: 1, length: 4 },
      { markerId: 'm1', start: 6, length: 4 },
    ])
  })

  it('renvoie une liste vide pour un rang vide', () => {
    expect(runs([])).toEqual([])
  })
})

describe('comptages', () => {
  it('compte les cases par symbole', () => {
    expect(countSymbol(chart, 'k')).toBe(14)
    expect(countSymbol(chart, 'o')).toBe(2)
    expect(countSymbol(chart, 'z')).toBe(0)
  })

  it('compte les cases par marqueur, corrections comprises', () => {
    const overrides = { [overrideKey(1, 1)]: 'm2', [overrideKey(3, 1)]: null }
    expect(countMarker(chart, [knit, yarnOver], {}, 'm2')).toBe(2)
    expect(countMarker(chart, [knit, yarnOver], overrides, 'm2')).toBe(3)
    expect(countMarker(chart, [knit, yarnOver], overrides, 'm1')).toBe(12)
  })
})

describe('applyMagic (🪄 Colorer)', () => {
  it('crée un marqueur pour le symbole touché', () => {
    const next = applyMagic([knit], { id: 'm2', symbolId: 'o', color: '#ffc08a', name: 'Jetés' })
    expect(next).toEqual([knit, yarnOver])
  })

  it('nomme par défaut avec le symbole quand aucun nom n\'est donné', () => {
    const next = applyMagic([], { id: 'm1', symbolId: 'o', color: '#fff', name: '  ' })
    expect(next[0]?.name).toBe('o')
  })

  it('réutilise le marqueur existant du symbole : nouvelle couleur, nom conservé', () => {
    const next = applyMagic([knit], { id: 'm9', symbolId: 'k', color: '#000', name: '' })
    expect(next).toEqual([{ ...knit, color: '#000' }])
  })

  it('renomme le marqueur existant quand un nom est saisi', () => {
    const next = applyMagic([knit], { id: 'm9', symbolId: 'k', color: '#000', name: ' Fond écru ' })
    expect(next).toEqual([{ ...knit, color: '#000', name: 'Fond écru' }])
  })

  it('laisse les autres marqueurs intacts', () => {
    const next = applyMagic([knit, yarnOver], { id: 'm9', symbolId: 'o', color: '#000', name: '' })
    expect(next[0]).toBe(knit)
    expect(next[1]).toEqual({ ...yarnOver, color: '#000' })
  })

  it('ne modifie pas la liste reçue', () => {
    const list = [knit]
    applyMagic(list, { id: 'm2', symbolId: 'o', color: '#fff', name: 'x' })
    expect(list).toEqual([knit])
  })
})

describe('updateMarker', () => {
  it('recolore et renomme un marqueur sans toucher aux autres', () => {
    const next = updateMarker([knit, yarnOver], 'm2', { color: '#123456', name: 'Jeté' })
    expect(next[0]).toBe(knit)
    expect(next[1]).toEqual({ ...yarnOver, color: '#123456', name: 'Jeté' })
  })

  it('règle l’opacité d’un marqueur, qui survit à un changement de couleur (retour QA)', () => {
    const faded = updateMarker([knit, yarnOver], 'm2', { opacity: 50 })
    expect(faded[1]).toEqual({ ...yarnOver, opacity: 50 })
    expect(updateMarker(faded, 'm2', { color: '#123456' })[1]).toMatchObject({ color: '#123456', opacity: 50 })
  })

  it.each([10, 101, 55.5, Number.NaN])('refuse une opacité hors des bornes : %s', (opacity) => {
    expect(() => updateMarker([knit], 'm1', { opacity })).toThrow(RangeError)
  })

  it('garde le nom actuel quand le nouveau est vide', () => {
    expect(updateMarker([knit], 'm1', { name: '   ' })[0]?.name).toBe('Endroit')
  })

  it('renvoie la même liste quand le marqueur est inconnu', () => {
    const list = [knit]
    expect(updateMarker(list, 'nope', { color: '#fff' })).toBe(list)
  })
})

describe('removeMarker', () => {
  it('supprime le marqueur et les corrections qui le visaient', () => {
    const overrides = { [overrideKey(1, 1)]: 'm2', [overrideKey(1, 2)]: 'm1', [overrideKey(2, 1)]: null }
    const next = removeMarker([knit, yarnOver], overrides, 'm2')
    expect(next.markers).toEqual([knit])
    expect(next.overrides).toEqual({ [overrideKey(1, 2)]: 'm1', [overrideKey(2, 1)]: null })
  })
})

describe('toggleOverride (case par case)', () => {
  it("ajoute la case au marqueur quand elle n'en fait pas partie", () => {
    const next = toggleOverride(chart, [knit, yarnOver], {}, 'm2', 1, 1)
    expect(next).toEqual({ [overrideKey(1, 1)]: 'm2' })
  })

  it("l'en retire quand elle en fait déjà partie", () => {
    const next = toggleOverride(chart, [knit, yarnOver], {}, 'm2', 1, 2)
    expect(next).toEqual({ [overrideKey(1, 2)]: null })
  })

  it('ne modifie pas les corrections reçues', () => {
    const overrides = {}
    toggleOverride(chart, [knit], overrides, 'm1', 2, 1)
    expect(overrides).toEqual({})
  })
})
