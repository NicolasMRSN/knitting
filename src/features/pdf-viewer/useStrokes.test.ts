import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryDocumentRepository } from '../../data/memoryDocumentRepository'
import type { DocumentRepository, Stroke } from '../../domain/documents'
import { useStrokes, type NewStroke } from './useStrokes'

const POINTS = [
  { x: 0.1, y: 0.2 },
  { x: 0.4, y: 0.5 },
]
const draw = (over: Partial<NewStroke> = {}): NewStroke => ({
  page: 1,
  kind: 'pen',
  size: 'medium',
  color: '#d3334f',
  points: POINTS,
  ...over,
})

const stored = (id: string, documentId: string, createdAt: number, page = 1): Stroke => ({
  id,
  documentId,
  page,
  kind: 'pen',
  size: 'medium',
  color: '#d3334f',
  points: POINTS,
  createdAt,
})

/** `null` = aucun document (un `undefined` déclencherait la valeur par défaut). */
function setup(documentId: string | null = 'd1', repository: DocumentRepository = new MemoryDocumentRepository()) {
  const hook = renderHook(
    (props: { documentId: string | null; revision: number }) =>
      useStrokes({ documentId: props.documentId ?? undefined, repository, revision: props.revision }),
    { initialProps: { documentId, revision: 0 } },
  )
  return { ...hook, repository }
}

describe('useStrokes', () => {
  it('charge les traits du document, du plus ancien au plus récent', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.saveStroke(stored('b', 'd1', 2))
    await repository.saveStroke(stored('a', 'd1', 1))
    await repository.saveStroke(stored('autre', 'd2', 1))
    const { result } = setup('d1', repository)
    await waitFor(() => expect(result.current.strokes.map((stroke) => stroke.id)).toEqual(['a', 'b']))
  })

  it('reste vide sans document', () => {
    const { result } = setup(null)
    expect(result.current.strokes).toEqual([])
  })

  it('ne montre pas les traits du document précédent pendant le chargement du suivant', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.saveStroke(stored('a', 'd1', 1))
    const { result, rerender } = setup('d1', repository)
    await waitFor(() => expect(result.current.strokes).toHaveLength(1))
    rerender({ documentId: 'd2', revision: 0 })
    expect(result.current.strokes).toEqual([])
  })

  it('relit les traits quand la révision change (après une importation)', async () => {
    const { result, repository, rerender } = setup()
    await waitFor(() => expect(result.current.strokes).toEqual([]))
    await repository.saveStroke(stored('importé', 'd1', 1))
    rerender({ documentId: 'd1', revision: 1 })
    await waitFor(() => expect(result.current.strokes.map((stroke) => stroke.id)).toEqual(['importé']))
  })

  it('dit que la lecture a échoué au lieu de montrer une page vierge en silence', async () => {
    const repository = new MemoryDocumentRepository()
    vi.spyOn(repository, 'listStrokes').mockRejectedValue(new Error('IndexedDB bloquée'))
    const { result } = setup('d1', repository)
    await waitFor(() => expect(result.current.error).toMatch(/Impossible de lire les gribouillis/))
  })

  it('ajoute un trait : il apparaît tout de suite, puis il est enregistré', async () => {
    const { result, repository } = setup()
    let created: Stroke | undefined
    await act(async () => {
      created = await result.current.add(draw({ page: 3 }))
    })
    expect(created).toMatchObject({ documentId: 'd1', page: 3, kind: 'pen', color: '#d3334f' })
    expect(result.current.strokes).toEqual([created])
    expect(await repository.listStrokes('d1')).toEqual([created])
  })

  it('refuse un trait invalide sans rien enregistrer', async () => {
    const { result, repository } = setup()
    let created: Stroke | undefined = stored('x', 'x', 1)
    await act(async () => {
      created = await result.current.add(draw({ color: '#123456' }))
    })
    expect(created).toBeUndefined()
    expect(result.current.error).toBe('Ce trait ne peut pas être enregistré.')
    expect(await repository.listStrokes('d1')).toEqual([])
  })

  it('n’ajoute rien sans document', async () => {
    const { result } = setup(null)
    let created: Stroke | undefined = stored('x', 'x', 1)
    await act(async () => {
      created = await result.current.add(draw())
    })
    expect(created).toBeUndefined()
  })

  describe('quand le stockage échoue', () => {
    const failing = (memory = new MemoryDocumentRepository()): DocumentRepository => ({
      listByProject: (id) => memory.listByProject(id),
      add: (document, data) => memory.add(document, data),
      data: (id) => memory.data(id),
      hasDocument: (id) => memory.hasDocument(id),
      remove: (id) => memory.remove(id),
      listClips: (id) => memory.listClips(id),
      saveClip: (clip) => memory.saveClip(clip),
      removeClip: (id) => memory.removeClip(id),
      hasClip: (id) => memory.hasClip(id),
      listStrokes: (id) => memory.listStrokes(id),
      saveStroke: () => Promise.reject(new Error('quota')),
      removeStroke: () => Promise.reject(new Error('quota')),
      hasStroke: (id) => memory.hasStroke(id),
      clearPage: () => Promise.reject(new Error('quota')),
    })

    it('retire le trait affiché et le dit : jamais un trait à l’écran qui ne serait pas gardé', async () => {
      const { result } = setup('d1', failing())
      let created: Stroke | undefined = stored('x', 'x', 1)
      await act(async () => {
        created = await result.current.add(draw())
      })
      expect(created).toBeUndefined()
      expect(result.current.strokes).toEqual([])
      expect(result.current.error).toMatch(/enregistrer ce trait/)
    })

    it('garde le trait à l’écran quand l’effacement échoue, et le dit', async () => {
      const memory = new MemoryDocumentRepository()
      await memory.saveStroke(stored('a', 'd1', 1))
      const { result } = setup('d1', failing(memory))
      await waitFor(() => expect(result.current.strokes).toHaveLength(1))
      await act(() => result.current.remove('a'))
      expect(result.current.strokes).toHaveLength(1)
      expect(result.current.error).toMatch(/enregistrer cette modification/)
    })

    it('garde les traits de la page quand « tout effacer » échoue', async () => {
      const memory = new MemoryDocumentRepository()
      await memory.saveStroke(stored('a', 'd1', 1))
      const { result } = setup('d1', failing(memory))
      await waitFor(() => expect(result.current.strokes).toHaveLength(1))
      await act(() => result.current.clearPage(1))
      expect(result.current.strokes).toHaveLength(1)
      expect(result.current.error).toMatch(/enregistrer cette modification/)
    })
  })

  it('efface un trait, et ignore un identifiant inconnu', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.saveStroke(stored('a', 'd1', 1))
    await repository.saveStroke(stored('b', 'd1', 2))
    const { result } = setup('d1', repository)
    await waitFor(() => expect(result.current.strokes).toHaveLength(2))
    await act(() => result.current.remove('a'))
    await act(() => result.current.remove('inconnu'))
    expect(result.current.strokes.map((stroke) => stroke.id)).toEqual(['b'])
    expect((await repository.listStrokes('d1')).map((stroke) => stroke.id)).toEqual(['b'])
  })

  it('annule le dernier trait de la page, pas celui d’une autre page', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.saveStroke(stored('p1a', 'd1', 1, 1))
    await repository.saveStroke(stored('p1b', 'd1', 2, 1))
    await repository.saveStroke(stored('p2', 'd1', 3, 2))
    const { result } = setup('d1', repository)
    await waitFor(() => expect(result.current.strokes).toHaveLength(3))
    await act(() => result.current.undo(1))
    expect(result.current.strokes.map((stroke) => stroke.id)).toEqual(['p1a', 'p2'])
    await act(() => result.current.undo(1))
    await act(() => result.current.undo(1)) // plus rien à annuler sur cette page
    expect(result.current.strokes.map((stroke) => stroke.id)).toEqual(['p2'])
    expect(result.current.error).toBeNull()
  })

  it('efface tous les traits d’une page, et d’elle seule', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.saveStroke(stored('p1a', 'd1', 1, 1))
    await repository.saveStroke(stored('p1b', 'd1', 2, 1))
    await repository.saveStroke(stored('p2', 'd1', 3, 2))
    const { result } = setup('d1', repository)
    await waitFor(() => expect(result.current.strokes).toHaveLength(3))
    await act(() => result.current.clearPage(1))
    expect(result.current.strokes.map((stroke) => stroke.id)).toEqual(['p2'])
    expect((await repository.listStrokes('d1')).map((stroke) => stroke.id)).toEqual(['p2'])
  })

  it('n’écrit pas dans la liste du document suivant quand on a changé de PDF entre-temps', async () => {
    const repository = new MemoryDocumentRepository()
    const original = repository.saveStroke.bind(repository)
    repository.saveStroke = async (stroke) => {
      await new Promise<void>((resolve) => setTimeout(resolve, 20))
      return original(stroke)
    }
    const { result, rerender } = setup('d1', repository)
    let pending: Promise<Stroke | undefined> = Promise.resolve(undefined)
    act(() => {
      pending = result.current.add(draw())
    })
    rerender({ documentId: 'd2', revision: 0 })
    await act(async () => {
      await pending
    })
    expect(result.current.strokes).toEqual([])
  })
})

describe('useStrokes — une zone chacune', () => {
  const inZone = (id: string, zone: 'zone' | 'notes', createdAt: number): Stroke => ({ ...stored(id, 'd1', createdAt), zone })

  it('chaque zone ne voit que ses traits ; un trait d’avant les zones est dans les notes', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.saveStroke(inZone('haut', 'zone', 1))
    await repository.saveStroke(inZone('bas', 'notes', 2))
    await repository.saveStroke(stored('ancien', 'd1', 3))
    const top = renderHook(() => useStrokes({ documentId: 'd1', zone: 'zone', repository }))
    const notes = renderHook(() => useStrokes({ documentId: 'd1', repository }))
    await waitFor(() => expect(top.result.current.strokes.map((s) => s.id)).toEqual(['haut']))
    await waitFor(() => expect(notes.result.current.strokes.map((s) => s.id)).toEqual(['bas', 'ancien']))
  })

  it('un trait tracé dans une zone porte cette zone', async () => {
    const repository = new MemoryDocumentRepository()
    const top = renderHook(() => useStrokes({ documentId: 'd1', zone: 'zone', repository }))
    await act(async () => {
      await top.result.current.add(draw())
    })
    expect((await repository.listStrokes('d1')).map((s) => s.zone)).toEqual(['zone'])
  })

  describe('une grille chacune', () => {
    const onGrid = (id: string, gridId: string | undefined, createdAt: number, page = 1): Stroke => ({
      ...stored(id, 'd1', createdAt, page),
      zone: 'zone',
      ...(gridId ? { gridId } : {}),
    })
    const firstOfPage = (grid: string) => (page: number) => (page === 1 ? grid === 'g1' : false)

    it('une grille ne voit que ses traits, pas ceux d’une autre grille du même PDF', async () => {
      const repository = new MemoryDocumentRepository()
      await repository.saveStroke(onGrid('un', 'g1', 1))
      await repository.saveStroke(onGrid('deux', 'g2', 2))
      const first = renderHook(() => useStrokes({ documentId: 'd1', zone: 'zone', gridId: 'g1', repository }))
      const second = renderHook(() => useStrokes({ documentId: 'd1', zone: 'zone', gridId: 'g2', repository }))
      await waitFor(() => expect(first.result.current.strokes.map((s) => s.id)).toEqual(['un']))
      await waitFor(() => expect(second.result.current.strokes.map((s) => s.id)).toEqual(['deux']))
    })

    it('un trait tracé sur une grille porte cette grille, et rien d’autre n’en porte', async () => {
      const repository = new MemoryDocumentRepository()
      const grid = renderHook(() => useStrokes({ documentId: 'd1', zone: 'zone', gridId: 'g2', repository }))
      const notes = renderHook(() => useStrokes({ documentId: 'd1', repository }))
      await act(async () => {
        await grid.result.current.add(draw())
        await notes.result.current.add(draw())
      })
      const saved = await repository.listStrokes('d1')
      expect(saved.map((s) => s.gridId)).toEqual(['g2', undefined])
    })

    it('un trait d’avant les grilles va à la première grille de sa page, pas à toutes', async () => {
      const repository = new MemoryDocumentRepository()
      await repository.saveStroke(onGrid('ancien', undefined, 1))
      await repository.saveStroke(onGrid('ailleurs', undefined, 2, 5))
      const first = renderHook(() => useStrokes({ documentId: 'd1', zone: 'zone', gridId: 'g1', firstGridOnPage: firstOfPage('g1'), repository }))
      const second = renderHook(() => useStrokes({ documentId: 'd1', zone: 'zone', gridId: 'g2', firstGridOnPage: firstOfPage('g2'), repository }))
      await waitFor(() => expect(first.result.current.strokes.map((s) => s.id)).toEqual(['ancien']))
      await waitFor(() => expect(second.result.current.strokes).toEqual([]))
    })

    it('« tout effacer » et « annuler » ne touchent que les traits de cette grille', async () => {
      const repository = new MemoryDocumentRepository()
      await repository.saveStroke(onGrid('un', 'g1', 1))
      await repository.saveStroke(onGrid('deux', 'g2', 2))
      const first = renderHook(() => useStrokes({ documentId: 'd1', zone: 'zone', gridId: 'g1', repository }))
      await waitFor(() => expect(first.result.current.strokes).toHaveLength(1))
      await act(() => first.result.current.undo(1))
      expect((await repository.listStrokes('d1')).map((s) => s.id)).toEqual(['deux'])
      await act(() => first.result.current.clearPage(1))
      expect((await repository.listStrokes('d1')).map((s) => s.id)).toEqual(['deux'])
    })
  })

  it('« tout effacer » et « annuler » ne touchent que les traits de la zone', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.saveStroke(inZone('haut', 'zone', 1))
    await repository.saveStroke(inZone('bas', 'notes', 2))
    const top = renderHook(() => useStrokes({ documentId: 'd1', zone: 'zone', repository }))
    await waitFor(() => expect(top.result.current.strokes).toHaveLength(1))
    await act(() => top.result.current.clearPage(1))
    expect(top.result.current.strokes).toEqual([])
    expect((await repository.listStrokes('d1')).map((s) => s.id)).toEqual(['bas'])
    await act(() => top.result.current.undo(1))
    expect((await repository.listStrokes('d1')).map((s) => s.id)).toEqual(['bas'])
  })
})
