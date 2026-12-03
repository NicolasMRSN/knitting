import { describe, expect, it } from 'vitest'
import type { Chart, MagicMarker } from './markers'
import {
  applySample,
  deleteSelected,
  initialSession,
  pickColor,
  selectMarker,
  tapCell,
  toggleManual,
  type MagicSession,
} from './magicSession'

// rang 1 (bas) : e d o e ; rang 2 : e e d o
const chart: Chart = {
  rows: 2,
  cols: 4,
  cells: [
    ['e', 'd', 'o', 'e'],
    ['e', 'e', 'd', 'o'],
  ],
}
const knit: MagicMarker = { id: 'm1', name: 'Endroit', color: '#bcdcff', symbolId: 'e' }
const purl: MagicMarker = { id: 'm2', name: 'Envers', color: '#ffc2d9', symbolId: 'd' }
const fresh = initialSession('#ffc2d9')

describe('initialSession', () => {
  it('démarre sans sélection, sans exemple, avec la couleur proposée', () => {
    expect(fresh).toEqual({ selectedId: null, sample: null, manual: false, newColor: '#ffc2d9' })
  })
})

describe('tapCell', () => {
  it("choisit la case touchée comme exemple quand aucun marqueur n'est en case par case", () => {
    const result = tapCell(fresh, chart, [], {}, 1, 3)
    expect(result.session.sample).toEqual({ row: 1, col: 3, symbolId: 'o' })
    expect(result.overrides).toEqual({})
  })

  it("reprend la couleur du marqueur existant pour ce symbole", () => {
    const result = tapCell(fresh, chart, [knit], {}, 2, 1)
    expect(result.session.newColor).toBe('#bcdcff')
  })

  it('garde la couleur proposée quand le symbole n\'a pas de marqueur', () => {
    expect(tapCell(fresh, chart, [knit], {}, 1, 2).session.newColor).toBe('#ffc2d9')
  })

  it('quitte la sélection et la correction manuelle pour un nouvel exemple', () => {
    const editing: MagicSession = { ...fresh, selectedId: 'm1', manual: true }
    const result = tapCell({ ...editing, manual: false }, chart, [knit], {}, 1, 3)
    expect(result.session).toMatchObject({ selectedId: null, manual: false })
  })

  it('refuse une case hors de la grille', () => {
    expect(() => tapCell(fresh, chart, [], {}, 3, 1)).toThrow(RangeError)
    expect(() => tapCell(fresh, chart, [], {}, 1, 5)).toThrow(RangeError)
  })

  it('en case par case : ajoute la case au marqueur, puis l\'en retire', () => {
    const editing: MagicSession = { ...fresh, selectedId: 'm1', manual: true }
    const added = tapCell(editing, chart, [knit], {}, 1, 2) // un envers, hors du marqueur « Endroit »
    expect(added.overrides).toEqual({ '1,2': 'm1' })
    expect(added.session).toBe(editing)
    const removed = tapCell(editing, chart, [knit], added.overrides, 1, 2)
    expect(removed.overrides).toEqual({ '1,2': null })
  })
})

describe('selectMarker', () => {
  it('sélectionner un marqueur efface l\'exemple et la correction manuelle', () => {
    const session: MagicSession = { ...fresh, sample: { row: 1, col: 3, symbolId: 'o' }, manual: true }
    expect(selectMarker(session, 'm1')).toMatchObject({ selectedId: 'm1', sample: null, manual: false })
  })

  it('« Nouveau » désélectionne mais garde l\'exemple déjà choisi', () => {
    const session: MagicSession = { ...fresh, selectedId: 'm1', sample: { row: 1, col: 3, symbolId: 'o' } }
    expect(selectMarker(session, null)).toMatchObject({ selectedId: null, sample: { row: 1, col: 3, symbolId: 'o' } })
  })
})

describe('toggleManual', () => {
  it('bascule le mode case par case sur un marqueur sélectionné', () => {
    const selected = selectMarker(fresh, 'm1')
    expect(toggleManual(selected).manual).toBe(true)
    expect(toggleManual(toggleManual(selected)).manual).toBe(false)
  })

  it('ne fait rien sans marqueur sélectionné', () => {
    expect(toggleManual(fresh)).toBe(fresh)
  })
})

describe('pickColor', () => {
  it('recolore le marqueur sélectionné', () => {
    const result = pickColor(selectMarker(fresh, 'm1'), [knit, purl], '#bdeeb0')
    expect(result.markers).toEqual([{ ...knit, color: '#bdeeb0' }, purl])
    expect(result.session.newColor).toBe('#ffc2d9')
  })

  it('sans sélection, mémorise la couleur du futur marqueur', () => {
    const result = pickColor(fresh, [knit], '#bdeeb0')
    expect(result.markers).toEqual([knit])
    expect(result.session.newColor).toBe('#bdeeb0')
  })
})

describe('applySample (🪄 Colorer)', () => {
  const sampled: MagicSession = { ...fresh, sample: { row: 1, col: 3, symbolId: 'o' }, newColor: '#ffc08a' }

  it('crée le marqueur du symbole et le sélectionne', () => {
    const result = applySample(sampled, [knit], 'Jetés', 'm9')
    expect(result.markers).toEqual([knit, { id: 'm9', name: 'Jetés', color: '#ffc08a', symbolId: 'o' }])
    expect(result.session).toMatchObject({ selectedId: 'm9', sample: null, manual: false })
  })

  it('recolore le marqueur existant du symbole au lieu d\'en créer un second', () => {
    const onKnit: MagicSession = { ...sampled, sample: { row: 2, col: 1, symbolId: 'e' }, newColor: '#d9c2ff' }
    const result = applySample(onKnit, [knit], '', 'm9')
    expect(result.markers).toEqual([{ ...knit, color: '#d9c2ff' }])
    expect(result.session.selectedId).toBe('m1')
  })

  it("ne fait rien sans exemple", () => {
    expect(applySample(fresh, [knit], 'x', 'm9')).toEqual({ session: fresh, markers: [knit] })
  })
})

describe('deleteSelected', () => {
  it('supprime le marqueur sélectionné et ses corrections manuelles', () => {
    const session: MagicSession = { ...fresh, selectedId: 'm2', manual: true }
    const result = deleteSelected(session, [knit, purl], { '1,1': 'm2', '1,2': 'm1', '2,2': null })
    expect(result.markers).toEqual([knit])
    expect(result.overrides).toEqual({ '1,2': 'm1', '2,2': null })
    expect(result.session).toMatchObject({ selectedId: null, manual: false })
  })

  it('ne fait rien sans sélection', () => {
    const overrides = { '1,1': 'm2' }
    expect(deleteSelected(fresh, [knit, purl], overrides)).toEqual({ session: fresh, markers: [knit, purl], overrides })
  })
})
