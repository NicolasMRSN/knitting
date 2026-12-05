import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Chart, MagicMarker, Overrides } from '../../domain/charts'
import { useMagicEditor, type MagicChanges } from './useMagicEditor'

const chart: Chart = {
  rows: 2,
  cols: 4,
  cells: [
    ['e', 'd', 'o', 'e'],
    ['e', 'e', 'd', 'o'],
  ],
}
const knit: MagicMarker = { id: 'm1', name: 'Endroit', color: '#bcdcff', symbolId: 'e' }

function setup(markers: readonly MagicMarker[] = [knit], overrides: Overrides = {}) {
  const onChange = vi.fn<(changes: MagicChanges) => void>()
  const hook = renderHook(
    (props: { markers: readonly MagicMarker[]; overrides: Overrides }) => useMagicEditor({ chart, ...props, onChange }),
    { initialProps: { markers, overrides } },
  )
  return { ...hook, onChange }
}

describe('useMagicEditor', () => {
  it('démarre sans rien de sélectionné, avec la première couleur libre', () => {
    const { result } = setup()
    expect(result.current.session.selectedId).toBeNull()
    expect(result.current.session.newColor).not.toBe(knit.color)
    expect(result.current.nameDraft).toBe('')
    expect(result.current.armed).toBe(false)
  })

  it('un tap sur une case propose un exemple, puis « appliquer » crée le marqueur nommé par défaut', () => {
    const { result, onChange } = setup([])
    act(() => result.current.tapCell({ row: 1, stitch: 3 }))
    expect(result.current.session.sample).toMatchObject({ symbolId: 'o' })
    act(() => result.current.apply())
    const created = onChange.mock.calls[0]?.[0].markers
    expect(created).toHaveLength(1)
    expect(created?.[0]).toMatchObject({ name: 'Jeté', symbolId: 'o' })
    expect(result.current.nameDraft).toBe('Jeté')
  })

  it('appliquer sans exemple ne fait rien', () => {
    const { result, onChange } = setup([])
    act(() => result.current.apply())
    expect(onChange).not.toHaveBeenCalled()
  })

  it('le nom saisi l’emporte sur le nom par défaut', () => {
    const { result, onChange } = setup([])
    act(() => result.current.tapCell({ row: 1, stitch: 2 }))
    act(() => result.current.rename('Mes envers'))
    act(() => result.current.apply())
    expect(onChange.mock.calls.at(-1)?.[0].markers?.[0]?.name).toBe('Mes envers')
  })

  it('sélectionner un marqueur reprend son nom, et le renommer l’enregistre tout de suite', () => {
    const { result, onChange } = setup()
    act(() => result.current.select('m1'))
    expect(result.current.nameDraft).toBe('Endroit')
    act(() => result.current.rename('Jersey'))
    expect(onChange).toHaveBeenCalledWith({ markers: [{ ...knit, name: 'Jersey' }] })
    expect(result.current.nameDraft).toBe('Jersey')
  })

  it('renommer sans sélection ne change que le brouillon', () => {
    const { result, onChange } = setup()
    act(() => result.current.rename('Brouillon'))
    expect(result.current.nameDraft).toBe('Brouillon')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('changer de couleur un marqueur sélectionné l’enregistre ; sans sélection, la session retient la couleur', () => {
    const { result, onChange } = setup()
    act(() => result.current.chooseColor('#ffc08a'))
    expect(result.current.session.newColor).toBe('#ffc08a')
    expect(onChange).not.toHaveBeenCalled()
    act(() => result.current.select('m1'))
    act(() => result.current.chooseColor('#bdeeb0'))
    expect(onChange).toHaveBeenCalledWith({ markers: [{ ...knit, color: '#bdeeb0' }] })
  })

  it('la suppression demande deux appuis, et un autre geste la désarme', () => {
    const { result, onChange } = setup()
    act(() => result.current.select('m1'))
    act(() => result.current.remove())
    expect(result.current.armed).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    act(() => result.current.toggleManual())
    expect(result.current.armed).toBe(false)
    act(() => result.current.remove())
    act(() => result.current.remove())
    expect(onChange).toHaveBeenCalledWith({ markers: [], overrides: {} })
    expect(result.current.session.selectedId).toBeNull()
    expect(result.current.nameDraft).toBe('')
  })

  it('en mode manuel, un tap corrige la case sans créer de marqueur', () => {
    const { result, onChange } = setup()
    act(() => result.current.select('m1'))
    act(() => result.current.toggleManual())
    act(() => result.current.tapCell({ row: 1, stitch: 1 }))
    const change = onChange.mock.calls.at(-1)?.[0]
    expect(change?.overrides).toBeDefined()
    expect(change?.markers).toBeUndefined()
  })
})
