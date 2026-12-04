import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryDocumentRepository } from '../../data/memoryDocumentRepository'
import type { Clip, DocumentRepository } from '../../domain/documents'
import { useClips } from './useClips'

const REGION = { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }

const stored = (id: string, documentId: string, createdAt: number, name = id): Clip => ({
  id,
  documentId,
  name,
  page: 1,
  region: REGION,
  createdAt,
})

/** `null` = aucun document (un `undefined` déclencherait la valeur par défaut). */
function setup(documentId: string | null = 'd1', repository: DocumentRepository = new MemoryDocumentRepository()) {
  const hook = renderHook((props: { documentId: string | null }) => useClips({ documentId: props.documentId ?? undefined, repository }), {
    initialProps: { documentId },
  })
  return { ...hook, repository }
}

describe('useClips', () => {
  it('charge les captures du document, de la plus ancienne à la plus récente', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.saveClip(stored('b', 'd1', 2))
    await repository.saveClip(stored('a', 'd1', 1))
    await repository.saveClip(stored('autre', 'd2', 1))
    const { result } = setup('d1', repository)
    await waitFor(() => expect(result.current.clips.map((clip) => clip.id)).toEqual(['a', 'b']))
  })

  it('reste vide sans document', () => {
    const { result } = setup(null)
    expect(result.current.clips).toEqual([])
  })

  it('ne montre pas les captures du document précédent pendant le chargement du suivant', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.saveClip(stored('a', 'd1', 1))
    const { result, rerender } = setup('d1', repository)
    await waitFor(() => expect(result.current.clips).toHaveLength(1))
    rerender({ documentId: 'd2' })
    expect(result.current.clips).toEqual([])
  })

  it('ajoute une capture : enregistrée, listée, et renvoyée pour pouvoir l’afficher', async () => {
    const { result, repository } = setup()
    let created: Clip | undefined
    await act(async () => {
      created = await result.current.add({ page: 3, region: REGION, name: ' Torsades ' })
    })
    expect(created).toMatchObject({ documentId: 'd1', page: 3, name: 'Torsades', region: REGION })
    expect(result.current.clips).toEqual([created])
    expect(await repository.listClips('d1')).toEqual([created])
  })

  it('numérote « Note n » quand le nom est vide', async () => {
    const { result } = setup()
    await act(async () => {
      await result.current.add({ page: 1, region: REGION, name: '' })
    })
    await act(async () => {
      await result.current.add({ page: 1, region: REGION, name: '' })
    })
    expect(result.current.clips.map((clip) => clip.name)).toEqual(['Note 1', 'Note 2'])
  })

  it('renomme une capture, en mémoire et dans le dépôt', async () => {
    const { result, repository } = setup()
    let created: Clip | undefined
    await act(async () => {
      created = await result.current.add({ page: 1, region: REGION, name: 'Avant' })
    })
    await act(async () => {
      await result.current.rename((created as Clip).id, 'Après')
    })
    expect(result.current.clips.map((clip) => clip.name)).toEqual(['Après'])
    expect((await repository.listClips('d1'))[0]?.name).toBe('Après')
  })

  it('ignore le renommage d’une capture inconnue', async () => {
    const { result } = setup()
    await act(async () => {
      await result.current.rename('inconnue', 'x')
    })
    expect(result.current.clips).toEqual([])
    expect(result.current.error).toBeNull()
  })

  it('supprime une capture, en mémoire et dans le dépôt', async () => {
    const { result, repository } = setup()
    let created: Clip | undefined
    await act(async () => {
      created = await result.current.add({ page: 1, region: REGION, name: 'a' })
    })
    await act(async () => {
      await result.current.remove((created as Clip).id)
    })
    expect(result.current.clips).toEqual([])
    expect(await repository.listClips('d1')).toEqual([])
  })

  it('n’ajoute rien sans document', async () => {
    const { result } = setup(null)
    let created: Clip | undefined = stored('x', 'x', 1)
    await act(async () => {
      created = await result.current.add({ page: 1, region: REGION, name: 'a' })
    })
    expect(created).toBeUndefined()
  })

  it('signale une zone invalide sans rien enregistrer', async () => {
    const { result, repository } = setup()
    let created: Clip | undefined = stored('x', 'x', 1)
    await act(async () => {
      created = await result.current.add({ page: 1, region: { x: 0.9, y: 0, w: 0.5, h: 0.5 }, name: 'a' })
    })
    expect(created).toBeUndefined()
    expect(result.current.error).toBe('Cette zone ne peut pas être enregistrée.')
    expect(await repository.listClips('d1')).toEqual([])
  })

  describe('quand le stockage échoue', () => {
    const failing = (): DocumentRepository => {
      const memory = new MemoryDocumentRepository()
      return {
        listByProject: (id) => memory.listByProject(id),
        add: (document, data) => memory.add(document, data),
        data: (id) => memory.data(id),
        hasDocument: (id) => memory.hasDocument(id),
        remove: (id) => memory.remove(id),
        listClips: (id) => memory.listClips(id),
        saveClip: () => Promise.reject(new Error('quota')),
        removeClip: () => Promise.reject(new Error('quota')),
        hasClip: (id) => memory.hasClip(id),
        listStrokes: (id) => memory.listStrokes(id),
        saveStroke: (stroke) => memory.saveStroke(stroke),
        removeStroke: (id) => memory.removeStroke(id),
        hasStroke: (id) => memory.hasStroke(id),
        clearPage: (id, page) => memory.clearPage(id, page),
      }
    }

    it('n’ajoute pas la capture et le dit', async () => {
      const { result } = setup('d1', failing())
      let created: Clip | undefined = stored('x', 'x', 1)
      await act(async () => {
        created = await result.current.add({ page: 1, region: REGION, name: 'a' })
      })
      expect(created).toBeUndefined()
      expect(result.current.clips).toEqual([])
      expect(result.current.error).toBe("Impossible d'enregistrer cette capture : l'espace de stockage est peut-être plein.")
    })

    it('garde la capture si la suppression échoue, et le dit', async () => {
      const repository = new MemoryDocumentRepository()
      await repository.saveClip(stored('a', 'd1', 1))
      const { result } = setup('d1', { ...failing(), listClips: (id) => repository.listClips(id) })
      await waitFor(() => expect(result.current.clips).toHaveLength(1))
      await act(async () => {
        await result.current.remove('a')
      })
      expect(result.current.clips).toHaveLength(1)
      expect(result.current.error).toBe("Impossible d'enregistrer cette modification.")
    })

    it('garde l’ancien nom si le renommage échoue, et le dit', async () => {
      const repository = new MemoryDocumentRepository()
      await repository.saveClip(stored('a', 'd1', 1, 'Ancien'))
      const { result } = setup('d1', { ...failing(), listClips: (id) => repository.listClips(id) })
      await waitFor(() => expect(result.current.clips).toHaveLength(1))
      await act(async () => {
        await result.current.rename('a', 'Nouveau')
      })
      expect(result.current.clips[0]?.name).toBe('Ancien')
      expect(result.current.error).toBe("Impossible d'enregistrer cette modification.")
    })
  })

  it('relit les captures quand la révision change (après une importation), sans perdre les ajouts en cours', async () => {
    const repository = new MemoryDocumentRepository()
    const { result, rerender } = renderHook(
      ({ revision }: { revision: number }) => useClips({ documentId: 'd1', repository, revision }),
      { initialProps: { revision: 0 } },
    )
    await waitFor(() => expect(result.current.clips).toEqual([]))
    await act(() => result.current.add({ page: 1, region: REGION, name: 'Locale' }))
    await repository.saveClip(stored('importee', 'd1', Date.now() + 1000))
    rerender({ revision: 1 })
    await waitFor(() => expect(result.current.clips.map((clip) => clip.name)).toEqual(['Locale', 'importee']))
  })

  it('dit que les captures sont illisibles au lieu de rester vide en silence', async () => {
    const repository = new MemoryDocumentRepository()
    vi.spyOn(repository, 'listClips').mockRejectedValue(new Error('IndexedDB bloquée'))
    const { result } = setup('d1', repository)
    await waitFor(() => expect(result.current.error).toMatch(/Impossible de lire les captures/))
  })

  it('une capture enregistrée après un changement de PDF ne touche pas aux captures du nouveau PDF', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.saveClip(stored('x', 'd2', 1))
    let release: () => void = () => undefined
    const slow = new Promise<void>((resolve) => {
      release = resolve
    })
    const save = repository.saveClip.bind(repository)
    repository.saveClip = async (clip) => {
      if (clip.documentId === 'd1') await slow
      return save(clip)
    }
    const { result, rerender } = setup('d1', repository)
    await waitFor(() => expect(result.current.clips).toEqual([]))
    let pending: Promise<Clip | undefined> = Promise.resolve(undefined)
    act(() => {
      pending = result.current.add({ page: 1, region: REGION, name: 'Lente' })
    })
    rerender({ documentId: 'd2' })
    await waitFor(() => expect(result.current.clips.map((clip) => clip.id)).toEqual(['x']))
    release()
    await act(async () => {
      await pending
    })
    expect(result.current.clips.map((clip) => clip.id)).toEqual(['x'])
  })
})
