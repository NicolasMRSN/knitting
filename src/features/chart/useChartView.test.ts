import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChartGeometry } from '../../domain/charts'
import { useChartView } from './useChartView'

const geometry: ChartGeometry = { cols: 40, rows: 48, cellWidth: 30, cellHeight: 26 }
const PHONE = { width: 340, height: 300 }

/** Sans animation : les déplacements « doux » arrivent d'un coup, on lit la vue visée tout de suite. */
beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query }))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function setup(row = 1, stitch = 1) {
  return renderHook(({ row: r, stitch: s }) => useChartView(geometry, r, s), { initialProps: { row, stitch } })
}

describe('useChartView', () => {
  it('ne calcule rien tant que le conteneur n’est pas mesuré ou reste trop petit', () => {
    const { result } = setup()
    expect(result.current.frame).toBeNull()
    act(() => result.current.measure({ width: 10, height: 10 }))
    expect(result.current.frame).toBeNull()
  })

  it('zoom et « tout voir » sont sans effet avant la mesure', () => {
    const { result } = setup()
    const before = result.current.view
    act(() => result.current.zoomBy('in'))
    act(() => result.current.toggle())
    expect(result.current.view).toBe(before)
  })

  it('se met au zoom de travail, centré sur le rang en cours, une fois mesuré', () => {
    const { result } = setup(24, 20)
    act(() => result.current.measure(PHONE))
    expect(result.current.frame).not.toBeNull()
    expect(result.current.view.scale).toBeGreaterThan(0)
    expect(result.current.current()).toEqual(result.current.view)
  })

  it('agrandit puis réduit avec les boutons, et revient au point de départ', () => {
    const { result } = setup()
    act(() => result.current.measure(PHONE))
    const start = result.current.view.scale
    act(() => result.current.zoomBy('in'))
    const zoomed = result.current.view.scale
    expect(zoomed).toBeGreaterThan(start)
    act(() => result.current.zoomBy('out'))
    expect(result.current.view.scale).toBeCloseTo(start)
  })

  it('« tout voir » bascule avec le zoom de travail', () => {
    const { result } = setup(24, 20)
    act(() => result.current.measure(PHONE))
    const work = result.current.view.scale
    act(() => result.current.toggle())
    const fit = result.current.view.scale
    expect(fit).toBeLessThan(work)
    act(() => result.current.toggle())
    expect(result.current.view.scale).toBeCloseTo(work)
  })

  it('ne remesure pas pour une taille identique', () => {
    const { result } = setup()
    act(() => result.current.measure(PHONE))
    const frame = result.current.frame
    act(() => result.current.measure({ ...PHONE }))
    expect(result.current.frame).toBe(frame)
  })

  it('suit la ligne surlignée près du bord, et arrête l’animation sur demande', () => {
    const { result, rerender } = setup(1, 1)
    act(() => result.current.measure(PHONE))
    act(() => result.current.toggle())
    act(() => result.current.toggle())
    const before = result.current.view
    rerender({ row: 48, stitch: 1 })
    expect(result.current.view.y).not.toBe(before.y)
    act(() => result.current.stop())
    expect(result.current.current()).toEqual(result.current.view)
  })

  it('pose une vue d’un coup avec goTo', () => {
    const { result } = setup()
    act(() => result.current.measure(PHONE))
    act(() => result.current.goTo({ scale: 1, x: 0, y: 0 }))
    expect(result.current.view).toEqual({ scale: 1, x: 0, y: 0 })
  })
})
