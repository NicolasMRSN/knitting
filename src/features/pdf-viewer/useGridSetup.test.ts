import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createPageGrid, DEFAULT_PROPOSAL, type GridProposal } from '../../domain/pagegrid'
import { fakeHandle } from './fakePdfEngine'
import { useGridSetup } from './useGridSetup'

const proposal: GridProposal = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 10, rows: 8 }

function setup(options: { detect?: () => Promise<GridProposal | null>; page?: number } = {}) {
  const onCreate = vi.fn<(grid: GridProposal & { documentId: string; page: number }) => void>()
  const onUpdate = vi.fn<(id: string, change: GridProposal) => void>()
  const onRemove = vi.fn<(id: string) => void>()
  const detect = vi.fn(options.detect ?? (async () => proposal))
  const hook = renderHook(
    (props: { page: number }) =>
      useGridSetup({ handle: fakeHandle(5), documentId: 'd1', page: props.page, onCreate, onUpdate, onRemove, detect }),
    { initialProps: { page: options.page ?? 4 } },
  )
  return { ...hook, onCreate, onUpdate, onRemove, detect }
}

describe('useGridSetup', () => {
  it('ne fait rien tant qu’on ne le demande pas', () => {
    expect(setup().result.current.setup).toBeNull()
  })

  it('démarre au calibrage à la main, cadre au milieu de la page, sans rien chercher ni enregistrer', () => {
    const { result, detect, onCreate } = setup()
    act(() => result.current.start())
    expect(result.current.setup).toEqual({ phase: 'manual', proposal: DEFAULT_PROPOSAL, notice: null, editingId: null })
    expect(detect).not.toHaveBeenCalled()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('reconnaît la grille à la demande, puis la propose sans l’enregistrer', async () => {
    const { result, onCreate, detect } = setup()
    act(() => result.current.start())
    act(() => result.current.detectGrid())
    expect(result.current.setup).toEqual({ phase: 'detecting' })
    await waitFor(() => expect(result.current.setup?.phase).toBe('proposal'))
    expect(result.current.setup).toMatchObject({ proposal })
    expect(detect).toHaveBeenCalledOnce()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('enregistre la proposition validée, rattachée au PDF et à la page', async () => {
    const { result, onCreate } = setup()
    act(() => result.current.start())
    act(() => result.current.detectGrid())
    await waitFor(() => expect(result.current.setup?.phase).toBe('proposal'))
    act(() => result.current.save())
    expect(onCreate).toHaveBeenCalledWith({ documentId: 'd1', page: 4, ...proposal })
    expect(result.current.setup).toBeNull()
  })

  it('passe de la proposition à l’ajustement à la main, avec la proposition', async () => {
    const { result } = setup()
    act(() => result.current.start())
    act(() => result.current.detectGrid())
    await waitFor(() => expect(result.current.setup?.phase).toBe('proposal'))
    act(() => result.current.correct())
    expect(result.current.setup).toEqual({ phase: 'manual', proposal, notice: null, editingId: null })
  })

  it('ignorer la proposition ramène au cadre réglé avant la recherche', async () => {
    const { result } = setup()
    act(() => result.current.start())
    act(() => result.current.setCounts(5, 3))
    act(() => result.current.detectGrid())
    await waitFor(() => expect(result.current.setup?.phase).toBe('proposal'))
    act(() => result.current.dismiss())
    expect(result.current.setup).toEqual({ phase: 'manual', proposal: { ...DEFAULT_PROPOSAL, columns: 5, rows: 3 }, notice: null, editingId: null })
  })

  it('garde le cadre réglé et le dit quand rien n’est détecté', async () => {
    const { result } = setup({ detect: async () => null })
    act(() => result.current.start())
    act(() => result.current.detectGrid())
    await waitFor(() => expect(result.current.setup?.phase).toBe('manual'))
    expect(result.current.setup).toMatchObject({ proposal: DEFAULT_PROPOSAL, notice: expect.stringMatching(/Aucune grille/) })
  })

  it('garde le cadre réglé et le dit quand l’analyse échoue', async () => {
    const { result } = setup({ detect: async () => Promise.reject(new Error('rendu')) })
    act(() => result.current.start())
    act(() => result.current.detectGrid())
    await waitFor(() => expect(result.current.setup).toMatchObject({ phase: 'manual', notice: expect.stringMatching(/analyser/) }))
  })

  it('règle le cadre, les colonnes et les rangs à la main, dans les bornes', () => {
    const { result, onCreate } = setup()
    act(() => result.current.start())
    act(() => result.current.update({ ...DEFAULT_PROPOSAL, box: { left: 0.2, top: 0.3, right: 0.7, bottom: 0.8 } }))
    act(() => result.current.setCounts(12, 0))
    act(() => result.current.save())
    expect(onCreate).toHaveBeenCalledWith({ documentId: 'd1', page: 4, box: { left: 0.2, top: 0.3, right: 0.7, bottom: 0.8 }, columns: 12, rows: 1 })
  })

  it('rouvre une grille existante pour la régler : elle est mise à jour, ou retirée', () => {
    const grid = createPageGrid({ id: 'g1', name: 'Grille 1', documentId: 'd1', page: 4, ...proposal })
    const { result, onUpdate, onRemove, onCreate } = setup()
    act(() => result.current.edit(grid))
    expect(result.current.setup).toEqual({ phase: 'manual', proposal, notice: null, editingId: 'g1' })
    act(() => result.current.setCounts(6, 6))
    act(() => result.current.save())
    expect(onUpdate).toHaveBeenCalledWith('g1', { ...proposal, columns: 6, rows: 6 })
    expect(onCreate).not.toHaveBeenCalled()

    act(() => result.current.edit(grid))
    act(() => result.current.remove())
    expect(onRemove).toHaveBeenCalledWith('g1')
    expect(result.current.setup).toBeNull()
  })

  it('règle une grille d’une autre page : l’état suit la page de la grille', () => {
    const grid = createPageGrid({ id: 'g2', name: 'Grille 2', documentId: 'd1', page: 2, ...proposal })
    const { result, rerender } = setup({ page: 4 })
    act(() => result.current.edit(grid))
    expect(result.current.setup).toBeNull()
    rerender({ page: 2 })
    expect(result.current.setup).toMatchObject({ phase: 'manual', editingId: 'g2' })
  })

  it('abandonne sans rien enregistrer, même pendant la recherche', async () => {
    let finish: (found: GridProposal | null) => void = () => undefined
    const { result, onCreate } = setup({ detect: () => new Promise((resolve) => (finish = resolve)) })
    act(() => result.current.start())
    act(() => result.current.detectGrid())
    act(() => result.current.cancel())
    await act(async () => finish(proposal))
    expect(result.current.setup).toBeNull()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('oublie l’ajout en changeant de page', () => {
    const { result, rerender } = setup()
    act(() => result.current.start())
    rerender({ page: 5 })
    expect(result.current.setup).toBeNull()
  })

  it('ne démarre pas sans PDF ouvert', () => {
    const { result } = renderHook(() =>
      useGridSetup({ handle: null, documentId: undefined, page: 1, onCreate: vi.fn(), onUpdate: vi.fn(), onRemove: vi.fn() }),
    )
    act(() => result.current.start())
    expect(result.current.setup).toBeNull()
  })
})
