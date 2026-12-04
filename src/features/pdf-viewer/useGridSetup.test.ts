import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createPageGrid, DEFAULT_PROPOSAL, type GridProposal, type PageGrid } from '../../domain/pagegrid'
import { fakeHandle } from './fakePdfEngine'
import { useGridSetup } from './useGridSetup'

const proposal: GridProposal = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 10, rows: 8 }

function setup(options: { detect?: () => Promise<GridProposal | null>; current?: PageGrid; page?: number } = {}) {
  const onSave = vi.fn<(grid: PageGrid | null) => void>()
  const detect = vi.fn(options.detect ?? (async () => proposal))
  const hook = renderHook(
    (props: { page: number }) =>
      useGridSetup({
        handle: fakeHandle(5),
        documentId: 'd1',
        page: props.page,
        current: options.current,
        onSave,
        detect,
      }),
    { initialProps: { page: options.page ?? 4 } },
  )
  return { ...hook, onSave, detect }
}

describe('useGridSetup', () => {
  it('ne fait rien tant qu’on ne le demande pas', () => {
    expect(setup().result.current.setup).toBeNull()
  })

  it('cherche la grille puis la propose, sans rien enregistrer', async () => {
    const { result, onSave } = setup()
    act(() => result.current.start())
    expect(result.current.setup).toEqual({ phase: 'detecting' })
    await waitFor(() => expect(result.current.setup).toEqual({ phase: 'proposal', proposal }))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('enregistre la proposition validée, rattachée au PDF et à la page', async () => {
    const { result, onSave } = setup()
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup?.phase).toBe('proposal'))
    act(() => result.current.save())
    expect(onSave).toHaveBeenCalledWith(createPageGrid({ documentId: 'd1', page: 4, ...proposal }))
    expect(result.current.setup).toBeNull()
  })

  it('passe au calibrage à la main depuis la proposition', async () => {
    const { result } = setup()
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup?.phase).toBe('proposal'))
    act(() => result.current.correct())
    expect(result.current.setup).toEqual({ phase: 'manual', proposal, notice: null, editing: false })
  })

  it('repart d’un cadre au milieu de la page quand rien n’est détecté, et le dit', async () => {
    const { result } = setup({ detect: async () => null })
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup?.phase).toBe('manual'))
    expect(result.current.setup).toMatchObject({ proposal: DEFAULT_PROPOSAL, notice: expect.stringMatching(/Aucune grille/) })
  })

  it('repart aussi du calibrage à la main quand l’analyse échoue', async () => {
    const { result } = setup({ detect: async () => Promise.reject(new Error('rendu')) })
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup).toMatchObject({ phase: 'manual', notice: expect.stringMatching(/analyser/) }))
  })

  it('règle le cadre, les colonnes et les rangs à la main, dans les bornes', async () => {
    const { result, onSave } = setup({ detect: async () => null })
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup?.phase).toBe('manual'))
    act(() => result.current.update({ ...DEFAULT_PROPOSAL, box: { left: 0.2, top: 0.3, right: 0.7, bottom: 0.8 } }))
    act(() => result.current.setCounts(12, 0))
    act(() => result.current.save())
    expect(onSave).toHaveBeenCalledWith(
      createPageGrid({ documentId: 'd1', page: 4, box: { left: 0.2, top: 0.3, right: 0.7, bottom: 0.8 }, columns: 12, rows: 1 }),
    )
  })

  it('rouvre la grille existante de la page pour la régler, et peut la retirer', () => {
    const current = createPageGrid({ documentId: 'd1', page: 4, ...proposal })
    const { result, onSave, detect } = setup({ current })
    act(() => result.current.start())
    expect(detect).not.toHaveBeenCalled()
    expect(result.current.setup).toEqual({ phase: 'manual', proposal, notice: null, editing: true })
    act(() => result.current.remove())
    expect(onSave).toHaveBeenCalledWith(null)
    expect(result.current.setup).toBeNull()
  })

  it('cherche une nouvelle grille quand celle du projet est sur une autre page', async () => {
    const current = createPageGrid({ documentId: 'd1', page: 2, ...proposal })
    const { result, detect } = setup({ current })
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup?.phase).toBe('proposal'))
    expect(detect).toHaveBeenCalledOnce()
  })

  it('abandonne sans rien enregistrer, même pendant la recherche', async () => {
    let finish: (found: GridProposal | null) => void = () => undefined
    const { result, onSave } = setup({ detect: () => new Promise((resolve) => (finish = resolve)) })
    act(() => result.current.start())
    act(() => result.current.cancel())
    await act(async () => finish(proposal))
    expect(result.current.setup).toBeNull()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('oublie la proposition en changeant de page', async () => {
    const { result, rerender } = setup()
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup?.phase).toBe('proposal'))
    rerender({ page: 5 })
    expect(result.current.setup).toBeNull()
  })

  it('ne démarre pas sans PDF ouvert', () => {
    const detect = vi.fn()
    const { result } = renderHook(() => useGridSetup({ handle: null, documentId: undefined, page: 1, current: undefined, onSave: vi.fn(), detect }))
    act(() => result.current.start())
    expect(result.current.setup).toBeNull()
    expect(detect).not.toHaveBeenCalled()
  })
})
