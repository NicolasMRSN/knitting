import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryDocumentRepository } from '../../data/memoryDocumentRepository'
import { createDocument } from '../../domain/documents'
import { fakePdfBytes, fakePdfEngine } from './fakePdfEngine'
import { usePatternPdf } from './usePatternPdf'

const file = (name: string, pageCount: number) => new File([fakePdfBytes(pageCount)], name, { type: 'application/pdf' })

/** `null` = aucun projet ouvert (un `undefined` activerait la valeur par défaut). */
async function setup(projectId: string | null = 'p1') {
  const repository = new MemoryDocumentRepository()
  const engine = fakePdfEngine()
  const hook = renderHook(() => usePatternPdf({ projectId: projectId ?? undefined, repository, engine }))
  return { repository, engine, ...hook }
}

describe('usePatternPdf', () => {
  it("ne fait rien tant qu'il n'y a pas de projet", async () => {
    const { result } = await setup(null)
    expect(result.current).toMatchObject({ documents: [], selected: undefined, handle: null, status: 'idle', error: null })
  })

  it('reste « vide » quand le projet n’a pas de PDF', async () => {
    const { result } = await setup()
    await waitFor(() => expect(result.current.documents).toEqual([]))
    expect(result.current.status).toBe('idle')
  })

  it("ouvre le dernier PDF ajouté d'un projet déjà garni", async () => {
    const repository = new MemoryDocumentRepository()
    await repository.add(createDocument({ id: 'a', projectId: 'p1', fileName: 'semaine1.pdf', pageCount: 2, now: 1 }), fakePdfBytes(2))
    await repository.add(createDocument({ id: 'b', projectId: 'p1', fileName: 'semaine2.pdf', pageCount: 4, now: 2 }), fakePdfBytes(4))
    const engine = fakePdfEngine()
    const { result } = renderHook(() => usePatternPdf({ projectId: 'p1', repository, engine }))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.selected?.id).toBe('b')
    expect(result.current.handle?.pageCount).toBe(4)
    expect(result.current.documents.map((document) => document.name)).toEqual(['semaine1', 'semaine2'])
  })

  it('ouvre de préférence le PDF demandé, et retombe sur le dernier s’il a disparu', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.add(createDocument({ id: 'a', projectId: 'p1', fileName: 'semaine1.pdf', pageCount: 2, now: 1 }), fakePdfBytes(2))
    await repository.add(createDocument({ id: 'b', projectId: 'p1', fileName: 'semaine2.pdf', pageCount: 4, now: 2 }), fakePdfBytes(4))
    const engine = fakePdfEngine()
    const preferred = renderHook(() => usePatternPdf({ projectId: 'p1', repository, engine, preferredId: 'a' }))
    await waitFor(() => expect(preferred.result.current.status).toBe('ready'))
    expect(preferred.result.current.selected?.id).toBe('a')
    const missing = renderHook(() => usePatternPdf({ projectId: 'p1', repository, engine, preferredId: 'disparu' }))
    await waitFor(() => expect(missing.result.current.status).toBe('ready'))
    expect(missing.result.current.selected?.id).toBe('b')
  })

  it('ajoute un PDF : il est enregistré, sélectionné et ouvert', async () => {
    const { result, repository } = await setup()
    await act(() => result.current.addFile(file('chale.pdf', 3)))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.selected).toMatchObject({ name: 'chale', pageCount: 3, projectId: 'p1' })
    expect(result.current.handle?.pageCount).toBe(3)
    expect(await repository.listByProject('p1')).toHaveLength(1)
  })

  it("refuse un fichier illisible sans rien enregistrer, et efface l'erreur à l'ajout suivant", async () => {
    const { result, repository } = await setup()
    await act(() => result.current.addFile(file('photo.pdf', 0)))
    expect(result.current.error).toMatch(/pas un PDF lisible/)
    expect(await repository.listByProject('p1')).toEqual([])
    await act(() => result.current.addFile(file('bon.pdf', 2)))
    expect(result.current.error).toBeNull()
  })

  it("signale un stockage qui refuse l'écriture", async () => {
    const { result, repository } = await setup()
    repository.add = () => Promise.reject(new Error('quota'))
    await act(() => result.current.addFile(file('gros.pdf', 2)))
    expect(result.current.error).toMatch(/enregistrer/)
    expect(result.current.documents).toEqual([])
  })

  it('retire un PDF du stockage et revient au précédent', async () => {
    const { result, repository } = await setup()
    await act(() => result.current.addFile(file('un.pdf', 2)))
    await act(() => result.current.addFile(file('deux.pdf', 5)))
    const second = result.current.selected?.id ?? ''
    await act(async () => expect(await result.current.removeFile(second)).toBe(true))
    expect(result.current.documents.map((document) => document.name)).toEqual(['un'])
    expect(result.current.selected?.name).toBe('un')
    expect(await repository.listByProject('p1')).toHaveLength(1)
  })

  it('garde le PDF et le dit quand le stockage refuse de le retirer', async () => {
    const { result, repository } = await setup()
    await act(() => result.current.addFile(file('un.pdf', 2)))
    repository.remove = () => Promise.reject(new Error('bloqué'))
    await act(async () => expect(await result.current.removeFile(result.current.selected?.id ?? '')).toBe(false))
    expect(result.current.error).toMatch(/retirer/)
    expect(result.current.documents).toHaveLength(1)
  })

  it('change de PDF et libère celui qu’on quitte', async () => {
    const { result, engine } = await setup()
    await act(() => result.current.addFile(file('un.pdf', 2)))
    await act(() => result.current.addFile(file('deux.pdf', 5)))
    await waitFor(() => expect(result.current.handle?.pageCount).toBe(5))
    const [first] = result.current.documents
    act(() => result.current.select(first?.id ?? ''))
    await waitFor(() => expect(result.current.handle?.pageCount).toBe(2))
    // Tout ce qui n'est plus affiché est détruit : il ne reste qu'un PDF ouvert.
    const live = engine.handles.filter((handle) => handle.destroy.mock.calls.length === 0)
    expect(live).toHaveLength(1)
  })

  it('signale un PDF stocké qui ne s’ouvre plus', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.add(createDocument({ id: 'a', projectId: 'p1', fileName: 'abime.pdf', pageCount: 1, now: 1 }), fakePdfBytes(0))
    const { result } = renderHook(() => usePatternPdf({ projectId: 'p1', repository, engine: fakePdfEngine() }))
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current.error).toMatch(/ouvrir/)
    expect(result.current.handle).toBeNull()
  })

  it('libère le PDF ouvert au démontage', async () => {
    const { result, engine, unmount } = await setup()
    await act(() => result.current.addFile(file('a.pdf', 2)))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    unmount()
    expect(engine.handles.every((handle) => handle.destroy.mock.calls.length > 0)).toBe(true)
  })

  it('refuse d’ajouter sans projet', async () => {
    const { result } = await setup(null)
    await act(() => result.current.addFile(file('a.pdf', 2)))
    expect(result.current.documents).toEqual([])
  })

  it('relit les PDF du projet quand la révision change (après une importation)', async () => {
    const repository = new MemoryDocumentRepository()
    const engine = fakePdfEngine()
    const { result, rerender } = renderHook(
      ({ revision }: { revision: number }) => usePatternPdf({ projectId: 'p1', repository, engine, revision }),
      { initialProps: { revision: 0 } },
    )
    await waitFor(() => expect(result.current.documents).toEqual([]))
    await repository.add(createDocument({ id: 'a', projectId: 'p1', fileName: 'importé.pdf', pageCount: 2, now: 1 }), fakePdfBytes(2))
    rerender({ revision: 1 })
    await waitFor(() => expect(result.current.documents.map((document) => document.id)).toEqual(['a']))
    await waitFor(() => expect(result.current.status).toBe('ready'))
  })

  it('dit que la liste des PDF est illisible au lieu de rester vide en silence', async () => {
    const repository = new MemoryDocumentRepository()
    vi.spyOn(repository, 'listByProject').mockRejectedValue(new Error('IndexedDB bloquée'))
    const { result } = renderHook(() => usePatternPdf({ projectId: 'p1', repository, engine: fakePdfEngine() }))
    await waitFor(() => expect(result.current.error).toMatch(/Impossible de lire les PDF/))
  })

  it('signale un fichier qui ne peut pas être lu', async () => {
    const { result } = await setup()
    const unreadable = file('a.pdf', 2)
    vi.spyOn(unreadable, 'arrayBuffer').mockRejectedValue(new Error('NotReadableError'))
    await act(() => result.current.addFile(unreadable))
    expect(result.current.error).toMatch(/lire ce fichier/)
    expect(result.current.documents).toEqual([])
  })

  it('ne présente pas comme prêt un PDF déjà libéré quand on y revient avant la fin d’un autre chargement', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.add(createDocument({ id: 'a', projectId: 'p1', fileName: 'a.pdf', pageCount: 2, now: 1 }), fakePdfBytes(2))
    await repository.add(createDocument({ id: 'b', projectId: 'p1', fileName: 'b.pdf', pageCount: 3, now: 2 }), fakePdfBytes(3))
    const readData = repository.data.bind(repository)
    repository.data = (id) => (id === 'b' ? new Promise<ArrayBuffer>(() => undefined) : readData(id))
    const { result } = renderHook(() => usePatternPdf({ projectId: 'p1', repository, engine: fakePdfEngine() }))
    await waitFor(() => expect(result.current.documents).toHaveLength(2))
    act(() => result.current.select('a'))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    const first = result.current.handle
    act(() => result.current.select('b')) // b ne s'ouvre jamais : a est libéré
    act(() => result.current.select('a'))
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.handle).not.toBe(first)
  })
})
