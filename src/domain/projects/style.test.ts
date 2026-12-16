import { describe, expect, it } from 'vitest'
import { createProject } from './project'
import { DEFAULT_MARKER_STYLE, markerColorsOf, markerStyleOf,readableOn, setMarkerStyle, setMarkOpacity, tint, veilColorOf } from './style'

describe('opacité des cases, couleur par couleur (retour QA)', () => {
  const project = createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })

  it('retient l’opacité d’une couleur sans toucher aux autres, et date le changement', () => {
    const faded = setMarkOpacity(setMarkOpacity(project, '#FF6A00', 50, 2000), '#2f5d62', 80, 3000)
    expect(faded.markOpacity).toEqual({ '#ff6a00': 50, '#2f5d62': 80 })
    expect(faded.updatedAt).toBe(3000)
  })

  it('ne garde rien pour une couleur redevenue opaque', () => {
    const faded = setMarkOpacity(project, '#ff6a00', 50, 2000)
    expect(setMarkOpacity(faded, '#ff6a00', 100, 3000)).not.toHaveProperty('markOpacity')
    expect(setMarkOpacity(setMarkOpacity(faded, '#2f5d62', 60, 2000), '#ff6a00', 100, 3000).markOpacity).toEqual({ '#2f5d62': 60 })
  })

  it('rend le même projet quand rien ne change', () => {
    expect(setMarkOpacity(project, '#ff6a00', 100, 2000)).toBe(project)
  })

  it('refuse une couleur illisible ou une opacité hors des bornes', () => {
    expect(() => setMarkOpacity(project, 'url(#x)', 50, 2000)).toThrow(RangeError)
    expect(() => setMarkOpacity(project, '#ff6a00', 0, 2000)).toThrow(RangeError)
  })
})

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
