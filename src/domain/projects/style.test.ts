import { describe, expect, it } from 'vitest'
import { createProject } from './project'
import { DEFAULT_MARKER_STYLE, markerColorsOf, markerStyleOf,readableOn, setMarkerStyle, tint, veilColorOf } from './style'

describe('couleurs affichées à un rang', () => {
  it('reprend rang et colonne, et le voile du moment', () => {
    const style = { ...DEFAULT_MARKER_STYLE, parity: true, oddColor: '#111111', evenColor: '#222222' }
    expect(markerColorsOf(style, 3)).toEqual({ row: style.rowColor, column: style.columnColor, veil: '#111111' })
    expect(markerColorsOf(style, 4).veil).toBe('#222222')
  })
})

describe('teintes des marqueurs', () => {
  it('dilue une couleur pour voiler sans cacher', () => {
    expect(tint('#d9663f', 0.25)).toBe('rgba(217, 102, 63, 0.25)')
  })

  it('choisit une encre lisible sur la couleur choisie, claire ou sombre', () => {
    expect(readableOn('#f2b705')).toBe('#1f1a24')
    expect(readableOn('#ffffff')).toBe('#1f1a24')
    expect(readableOn('#2f5d62')).toBe('#ffffff')
    expect(readableOn('#000000')).toBe('#ffffff')
  })
})

const project = createProject({ id: 'p1', name: 'Pull', totalStitches: 1, now: 1000 })

describe('couleurs des marqueurs', () => {
  it('a des couleurs de départ tant qu’on n’en choisit pas', () => {
    expect(markerStyleOf(project)).toEqual(DEFAULT_MARKER_STYLE)
  })

  it('retient une couleur choisie, écrite sous sa forme gardée, et date le changement', () => {
    const styled = setMarkerStyle(project, { rowColor: '#3A78C2', parity: true }, 5000)
    expect(styled.markerStyle).toEqual({ ...DEFAULT_MARKER_STYLE, rowColor: '#3a78c2', parity: true })
    expect(styled.updatedAt).toBe(5000)
  })

  it('rend le même projet quand rien ne change', () => {
    expect(setMarkerStyle(project, { rowColor: DEFAULT_MARKER_STYLE.rowColor }, 5000)).toBe(project)
  })

  it('refuse ce qui n’est pas un code de couleur (il est affiché tel quel en CSS)', () => {
    expect(() => setMarkerStyle(project, { columnColor: 'url(#x)' }, 5000)).toThrow(RangeError)
  })

  it('le voile alterne avec la parité du rang quand on le demande, sinon il garde sa couleur', () => {
    const style = { ...DEFAULT_MARKER_STYLE, veilColor: '#111111', oddColor: '#222222', evenColor: '#333333' }
    expect([1, 2].map((row) => veilColorOf(style, row))).toEqual(['#111111', '#111111'])
    expect([1, 2, 3].map((row) => veilColorOf({ ...style, parity: true }, row))).toEqual(['#222222', '#333333', '#222222'])
  })
})
