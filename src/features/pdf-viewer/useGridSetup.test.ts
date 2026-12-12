import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createPageGrid, DEFAULT_PROPOSAL, linePosition, MARK_COLORS, type GridProposal, type PageDetection } from '../../domain/pagegrid'
import { fakeHandle } from './fakePdfEngine'
import { useGridSetup, type GridChange } from './useGridSetup'

const proposal: GridProposal = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 10, rows: 8 }
const lines = { vertical: [0.1, 0.9], horizontal: [0.2, 0.6] }
const found = (grid: GridProposal | null): PageDetection => ({ proposal: grid, lines })

function setup(options: { detect?: () => Promise<PageDetection>; page?: number } = {}) {
  const onCreate = vi.fn<(grid: GridProposal & { documentId: string; page: number }) => void>()
  const onUpdate = vi.fn<(id: string, change: GridChange) => void>()
  const onRemove = vi.fn<(id: string) => void>()
  const detect = vi.fn(options.detect ?? (async () => found(proposal)))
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

  it('cherche la grille dès qu’on en ajoute une, sans rien enregistrer', async () => {
    const { result, detect, onCreate } = setup()
    act(() => result.current.start())
    expect(result.current.setup).toEqual({ phase: 'detecting' })
    await waitFor(() => expect(result.current.setup?.phase).toBe('manual'))
    expect(detect).toHaveBeenCalledOnce()
    expect(result.current.setup).toMatchObject({ proposal, lines, editingId: null, notice: expect.stringMatching(/trouvée/) })
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('enregistre le cadre validé, rattaché au PDF et à la page', async () => {
    const { result, onCreate } = setup()
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup?.phase).toBe('manual'))
    act(() => result.current.save())
    expect(onCreate).toHaveBeenCalledWith({ documentId: 'd1', page: 4, ...proposal })
    expect(result.current.setup).toBeNull()
  })

  it('garde le cadre du milieu de la page et le dit quand rien n’est détecté, mais garde les filets', async () => {
    const { result } = setup({ detect: async () => found(null) })
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup?.phase).toBe('manual'))
    expect(result.current.setup).toMatchObject({ proposal: DEFAULT_PROPOSAL, lines, notice: expect.stringMatching(/Aucune grille/) })
  })

  it('garde le cadre du milieu et le dit quand l’analyse échoue', async () => {
    const { result } = setup({ detect: async () => Promise.reject(new Error('rendu')) })
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup).toMatchObject({ phase: 'manual', notice: expect.stringMatching(/analyser/) }))
  })

  it('cherche de nouveau à la demande : le cadre trouvé remplace celui qu’on avait réglé', async () => {
    const second: GridProposal = { ...proposal, columns: 6, rows: 5 }
    const detect = vi.fn().mockResolvedValueOnce(found(null)).mockResolvedValueOnce(found(second))
    const { result } = setup({ detect })
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup?.phase).toBe('manual'))
    act(() => result.current.detectGrid())
    await waitFor(() => expect(result.current.setup).toMatchObject({ phase: 'manual', proposal: second }))
    expect(detect).toHaveBeenCalledTimes(2)
  })

  it('ne cherche pas de nouveau pendant une recherche', () => {
    const { result, detect } = setup({ detect: () => new Promise(() => undefined) })
    act(() => result.current.start())
    act(() => result.current.detectGrid())
    expect(detect).toHaveBeenCalledOnce()
  })

  it('règle le cadre, les colonnes et les rangs à la main, dans les bornes', async () => {
    const { result, onCreate } = setup()
    act(() => result.current.start())
    await waitFor(() => expect(result.current.setup?.phase).toBe('manual'))
    act(() => result.current.update({ ...DEFAULT_PROPOSAL, box: { left: 0.2, top: 0.3, right: 0.7, bottom: 0.8 } }))
    act(() => result.current.setCounts(12, 0))
    act(() => result.current.save())
    expect(onCreate).toHaveBeenCalledWith({ documentId: 'd1', page: 4, box: { left: 0.2, top: 0.3, right: 0.7, bottom: 0.8 }, columns: 12, rows: 1 })
  })

  it('ne règle rien pendant la recherche', () => {
    const { result, onCreate } = setup({ detect: () => new Promise(() => undefined) })
    act(() => result.current.start())
    act(() => result.current.update(proposal))
    act(() => result.current.setCounts(3, 3))
    act(() => result.current.save())
    act(() => result.current.remove())
    expect(result.current.setup).toEqual({ phase: 'detecting' })
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('rouvre une grille existante pour la régler, sans rien chercher : elle est mise à jour, ou retirée', () => {
    const grid = createPageGrid({ id: 'g1', name: 'Grille 1', documentId: 'd1', page: 4, ...proposal })
    const { result, onUpdate, onRemove, onCreate, detect } = setup()
    act(() => result.current.edit(grid))
    expect(result.current.setup).toMatchObject({ phase: 'manual', proposal, notice: null, editingId: 'g1' })
    expect(detect).not.toHaveBeenCalled()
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
    let finish: (result: PageDetection) => void = () => undefined
    const { result, onCreate } = setup({ detect: () => new Promise((resolve) => (finish = resolve)) })
    act(() => result.current.start())
    act(() => result.current.cancel())
    await act(async () => finish(found(proposal)))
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

describe('useGridSetup : les lignes une à une', () => {
  const [orange] = MARK_COLORS as unknown as [string]
  const small: GridProposal = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 4, rows: 4 }

  async function ready(shape: GridProposal = small) {
    const hook = setup({ detect: async () => found(shape) })
    act(() => hook.result.current.start())
    await waitFor(() => expect(hook.result.current.setup?.phase).toBe('manual'))
    return hook
  }
  const manual = (hook: Awaited<ReturnType<typeof ready>>) => {
    const current = hook.result.current.setup
    if (current?.phase !== 'manual') throw new Error('pas au réglage')
    return current
  }

  it('commence sur la première ligne des colonnes', async () => {
    const hook = await ready()
    expect(manual(hook)).toMatchObject({ axis: 'column', line: 1 })
  })

  it('n’affiche la ligne à corriger qu’à la demande, et la recache', async () => {
    const hook = await ready()
    expect(manual(hook).correcting).toBeFalsy()
    act(() => hook.result.current.setCorrecting(true))
    expect(manual(hook)).toMatchObject({ correcting: true, axis: 'column', line: 1 })
    act(() => hook.result.current.setCorrecting(false))
    expect(manual(hook).correcting).toBe(false)
  })

  it('choisit une ligne, du côté des colonnes ou des rangs, dans les bornes', async () => {
    const hook = await ready()
    act(() => hook.result.current.selectLine('column', 3))
    expect(manual(hook)).toMatchObject({ axis: 'column', line: 3 })
    act(() => hook.result.current.selectLine('column', 9))
    expect(manual(hook)).toMatchObject({ line: 3 })
    act(() => hook.result.current.selectLine('row', 2))
    expect(manual(hook)).toMatchObject({ axis: 'row', line: 2 })
    act(() => hook.result.current.selectLine('row', 0))
    expect(manual(hook)).toMatchObject({ axis: 'row', line: 1 })
  })

  it('déplace la ligne choisie sans toucher aux autres, et l’enregistre avec la grille', async () => {
    const hook = await ready()
    act(() => hook.result.current.selectLine('column', 2))
    act(() => hook.result.current.moveLine(0.55))
    const { proposal } = manual(hook)
    expect(linePosition(proposal, 'column', 2)).toBeCloseTo(0.55)
    expect(linePosition(proposal, 'column', 1)).toBeCloseTo(0.3)
    act(() => hook.result.current.save())
    expect(hook.onCreate).toHaveBeenCalledWith(expect.objectContaining({ columns: 4, columnCuts: expect.any(Array) as unknown }))
  })

  it('coupe la case qui suit la ligne : une colonne de plus, la nouvelle ligne est choisie', async () => {
    const hook = await ready()
    act(() => hook.result.current.selectLine('column', 1))
    act(() => hook.result.current.addLine())
    expect(manual(hook)).toMatchObject({ axis: 'column', line: 2, proposal: { columns: 5 } })
    expect(linePosition(manual(hook).proposal, 'column', 2)).toBeCloseTo(0.3 + 0.1)
  })

  it('retire la ligne choisie : une colonne de moins, la ligne choisie reste dans les bornes', async () => {
    const hook = await ready()
    act(() => hook.result.current.selectLine('column', 3))
    act(() => hook.result.current.removeLine())
    expect(manual(hook)).toMatchObject({ line: 2, proposal: { columns: 3 } })
  })

  it('refait les lignes d’équerre quand on change le nombre de colonnes ou de rangs', async () => {
    const hook = await ready()
    act(() => hook.result.current.moveLine(0.2))
    expect(manual(hook).proposal.columnCuts).toBeDefined()
    act(() => hook.result.current.setCounts(6, 4))
    expect(manual(hook).proposal).not.toHaveProperty('columnCuts')
    expect(manual(hook)).toMatchObject({ line: 1, proposal: { columns: 6 } })
  })

  it('garde les lignes quand on déplace un coin', async () => {
    const hook = await ready()
    act(() => hook.result.current.moveLine(0.2))
    act(() => hook.result.current.update({ ...manual(hook).proposal, box: { left: 0.05, top: 0.2, right: 0.9, bottom: 0.6 } }))
    expect(manual(hook).proposal.columnCuts).toBeDefined()
  })

  it('une grille réglée garde ses cases colorées, qui suivent les lignes ajoutées ou retirées', () => {
    const grid = createPageGrid({ id: 'g1', name: 'G', documentId: 'd1', page: 4, ...small, marks: { '1,1': orange, '1,2': orange } })
    const { result, onUpdate } = setup()
    act(() => result.current.edit(grid))
    // La ligne 3 est la dernière : la case qui la suit est la colonne 1, la plus à droite.
    act(() => result.current.selectLine('column', 3))
    act(() => result.current.addLine())
    act(() => result.current.save())
    const [, change] = onUpdate.mock.calls[0] as [string, GridChange]
    expect(change.columns).toBe(5)
    expect(change.marks).toEqual({ '1,1': orange, '1,2': orange, '1,3': orange })
  })

  it('une grille réglée sans rien toucher aux lignes ne passe pas de lignes', () => {
    const grid = createPageGrid({ id: 'g1', name: 'G', documentId: 'd1', page: 4, ...small })
    const { result, onUpdate } = setup()
    act(() => result.current.edit(grid))
    act(() => result.current.save())
    expect(onUpdate).toHaveBeenCalledWith('g1', small)
  })

  it('ne règle aucune ligne pendant la recherche', () => {
    const { result } = setup({ detect: () => new Promise(() => undefined) })
    act(() => result.current.start())
    act(() => result.current.selectLine('row', 1))
    act(() => result.current.moveLine(0.3))
    act(() => result.current.addLine())
    act(() => result.current.removeLine())
    expect(result.current.setup).toEqual({ phase: 'detecting' })
  })
})
