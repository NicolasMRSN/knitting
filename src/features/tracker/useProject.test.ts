import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryProjectRepository } from '../../data/memoryProjectRepository'
import { createPageGrid } from '../../domain/pagegrid'
import { addPageGrid, createProject, createWrittenProject, linkPageGrids, type Project, type ProjectRepository } from '../../domain/projects'
import { createDemoProject } from '../chart/demoChart'
import { useProject } from './useProject'

const bootstrap = () => createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })

const fixedNow = () => 5000

function setup(repository: ProjectRepository = new MemoryProjectRepository(), now = () => 5000) {
  const hook = renderHook(() => useProject(repository, bootstrap, now))
  return { repository, ...hook }
}

const ready = async (result: { current: ReturnType<typeof useProject> }) => {
  await waitFor(() => expect(result.current.project).not.toBeNull())
  return result.current.project as Project
}

describe('useProject', () => {
  it("crée et enregistre un premier projet quand l'appareil n'en a aucun", async () => {
    const { repository, result } = setup()
    expect(result.current.project).toBeNull()
    expect((await ready(result)).name).toBe('Pull')
    expect(await repository.list()).toHaveLength(1)
  })

  it('ne crée qu’un seul projet de démonstration au premier lancement, même quand l’effet tourne deux fois', async () => {
    const repository = new MemoryProjectRepository()
    const { result } = renderHook(() => useProject(repository, createDemoProject), { wrapper: StrictMode })
    await ready(result)
    await waitFor(async () => expect(await repository.list()).toHaveLength(1))
  })

  it('reprend le projet le plus récent', async () => {
    const repository = new MemoryProjectRepository()
    await repository.save({ ...bootstrap(), id: 'vieux', name: 'Ancien', updatedAt: 1 })
    await repository.save({ ...bootstrap(), id: 'recent', name: 'Récent', updatedAt: 9 })
    const { result } = setup(repository)
    expect((await ready(result)).name).toBe('Récent')
  })

  it('ouvre le projet demandé, et le rend le plus récent pour le prochain démarrage', async () => {
    const repository = new MemoryProjectRepository()
    await repository.save({ ...bootstrap(), id: 'vieux', name: 'Ancien', updatedAt: 1 })
    await repository.save({ ...bootstrap(), id: 'recent', name: 'Récent', updatedAt: 9 })
    const { result } = renderHook(() => useProject(repository, bootstrap, fixedNow, 'vieux'))
    expect((await ready(result)).name).toBe('Ancien')
    await waitFor(async () => expect((await repository.list())[0]?.id).toBe('vieux'))
  })

  it('garde le vrai projet quand l’écriture de « dernier utilisé » échoue', async () => {
    const repository = new MemoryProjectRepository()
    await repository.save({ ...bootstrap(), id: 'vrai', name: 'Mon vrai projet', updatedAt: 1 })
    repository.save = () => Promise.reject(new Error('plein'))
    const { result } = renderHook(() => useProject(repository, bootstrap, fixedNow, 'vrai'))
    expect((await ready(result)).name).toBe('Mon vrai projet')
    expect(result.current.saveError).toBeNull()
  })

  it('retombe sur le projet le plus récent quand celui demandé n’existe plus', async () => {
    const repository = new MemoryProjectRepository()
    await repository.save({ ...bootstrap(), id: 'recent', name: 'Récent', updatedAt: 9 })
    const { result } = renderHook(() => useProject(repository, bootstrap, fixedNow, 'supprime'))
    expect((await ready(result)).name).toBe('Récent')
  })

  it('enregistre chaque changement de rang', async () => {
    const { repository, result } = setup()
    await ready(result)
    act(() => result.current.dispatch({ type: 'NEXT_ROW' }))
    expect(result.current.project?.tracker.row).toBe(2)
    await waitFor(async () => expect((await repository.get('p1'))?.tracker.row).toBe(2))
    expect((await repository.get('p1'))?.updatedAt).toBe(5000)
  })

  it('avance aussi la grille suivie et ses grilles liées, en un seul rang (retour QA du 12 déc.)', async () => {
    const repository = new MemoryProjectRepository()
    const shape = { documentId: 'd1', page: 1, box: { left: 0, top: 0, right: 1, bottom: 1 }, columns: 10, rows: 8 }
    let project = createWrittenProject({ id: 'w1', name: 'Gilet', sections: [], now: 1000 })
    project = addPageGrid(project, createPageGrid({ ...shape, id: 'a', name: 'Devant' }), 1000)
    project = addPageGrid(project, createPageGrid({ ...shape, id: 'b', name: 'Torsade' }), 1000)
    await repository.save(linkPageGrids(project, 'a', 'b', true, 1000))
    const { result } = setup(repository)
    await ready(result)
    act(() => result.current.dispatch({ type: 'NEXT_ROW' }))
    expect(result.current.project?.tracker.row).toBe(2)
    await waitFor(async () => expect((await repository.get('w1'))?.pageGrids?.map((grid) => grid.done)).toEqual([1, 1]))
  })

  it('enregistre les réglages (mode du marqueur de rang)', async () => {
    const { repository, result } = setup()
    await ready(result)
    act(() => result.current.patch({ rowMode: 'inverted' }))
    await waitFor(async () => expect((await repository.get('p1'))?.rowMode).toBe('inverted'))
  })

  it('enregistre une modification calculée sur le projet courant, avec l’heure du moment', async () => {
    const { repository, result } = setup()
    await ready(result)
    act(() => result.current.change((project, at) => ({ ...project, name: 'Renommé', updatedAt: at })))
    await waitFor(async () => expect(await repository.get('p1')).toMatchObject({ name: 'Renommé', updatedAt: 5000 }))
  })

  it("n'écrit rien quand l'événement ne change rien", async () => {
    const repository = new MemoryProjectRepository()
    const save = vi.spyOn(repository, 'save')
    const { result } = setup(repository)
    await ready(result)
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1)) // création initiale
    act(() => result.current.dispatch({ type: 'PREV_ROW' })) // déjà au rang 1
    await act(async () => undefined)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it("garde l'ordre des écritures quand les taps s'enchaînent", async () => {
    const { repository, result } = setup()
    await ready(result)
    act(() => {
      for (let i = 0; i < 5; i++) result.current.dispatch({ type: 'NEXT_ROW' })
    })
    await waitFor(async () => expect((await repository.get('p1'))?.tracker.row).toBe(6))
  })

  it("signale l'échec d'une écriture sans perdre le suivi à l'écran", async () => {
    const repository = new MemoryProjectRepository()
    const { result } = setup(repository)
    await ready(result)
    vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('quota'))
    act(() => result.current.dispatch({ type: 'NEXT_ROW' }))
    await waitFor(() => expect(result.current.saveError).toMatch(/pas enregistré/))
    expect(result.current.project?.tracker.row).toBe(2)
  })

  it('repart sur un projet en mémoire quand le stockage est illisible', async () => {
    const repository = new MemoryProjectRepository()
    vi.spyOn(repository, 'list').mockRejectedValue(new Error('IndexedDB bloquée'))
    const { result } = setup(repository)
    expect((await ready(result)).name).toBe('Pull')
    expect(result.current.saveError).toMatch(/stockage/i)
  })

  // Sinon le projet de secours, plus récent, masquerait le vrai projet au prochain démarrage.
  it("n'écrit jamais le projet de secours quand le chargement a échoué", async () => {
    const repository = new MemoryProjectRepository()
    vi.spyOn(repository, 'list').mockRejectedValue(new Error('IndexedDB bloquée'))
    const save = vi.spyOn(repository, 'save')
    const { result } = setup(repository)
    await ready(result)
    act(() => result.current.dispatch({ type: 'NEXT_ROW' }))
    await waitFor(() => expect(result.current.project?.tracker.row).toBe(2))
    expect(save).not.toHaveBeenCalled()
    expect(result.current.saveError).toMatch(/stockage/i)
  })

  it('remplace le projet affiché après une importation', async () => {
    const { result } = setup()
    const first = await ready(result)
    const imported: Project = { ...first, name: 'Importé', updatedAt: 9000 }
    act(() => result.current.replace(imported))
    expect(result.current.project?.name).toBe('Importé')
  })
})
