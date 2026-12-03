import { describe, expect, it } from 'vitest'
import { createProject, type Project, type ProjectRepository } from '../domain/projects'

const make = (id: string, updatedAt: number, name = id): Project => ({
  ...createProject({ id, name, totalRows: 48, totalStitches: 40, now: updatedAt }),
})

/**
 * Contrat commun à tous les dépôts de projets (Dexie, mémoire…) : un nouveau dépôt est valide
 * s'il passe exactement ces tests.
 */
export function describeProjectRepository(
  label: string,
  create: () => Promise<ProjectRepository> | ProjectRepository,
): void {
  describe(`ProjectRepository — ${label}`, () => {
    it('est vide au départ', async () => {
      const repository = await create()
      expect(await repository.list()).toEqual([])
      expect(await repository.get('absent')).toBeUndefined()
    })

    it('relit exactement ce qui a été enregistré', async () => {
      const repository = await create()
      const project = make('p1', 1000, 'Pull')
      await repository.save(project)
      expect(await repository.get('p1')).toEqual(project)
    })

    it('écrase le projet de même identifiant', async () => {
      const repository = await create()
      await repository.save(make('p1', 1000, 'ancien'))
      await repository.save(make('p1', 2000, 'nouveau'))
      expect(await repository.list()).toHaveLength(1)
      expect((await repository.get('p1'))?.name).toBe('nouveau')
    })

    it('liste le plus récemment modifié en premier', async () => {
      const repository = await create()
      await repository.save(make('vieux', 1000))
      await repository.save(make('recent', 3000))
      await repository.save(make('milieu', 2000))
      expect((await repository.list()).map((project) => project.id)).toEqual(['recent', 'milieu', 'vieux'])
    })

    it('enregistre plusieurs projets d’un coup', async () => {
      const repository = await create()
      await repository.saveMany([make('a', 1), make('b', 2)])
      expect(await repository.list()).toHaveLength(2)
    })

    it('supprime un projet, et ignore un identifiant inconnu', async () => {
      const repository = await create()
      await repository.save(make('a', 1))
      await repository.remove('a')
      await repository.remove('inconnu')
      expect(await repository.list()).toEqual([])
    })

    it('garde l’état de suivi (rang, colonne, compteurs) à l’identique', async () => {
      const repository = await create()
      const base = make('p1', 1000)
      const project: Project = {
        ...base,
        tracker: {
          ...base.tracker,
          row: 17,
          stitch: 23,
          counters: [
            { id: 'c1', name: 'Torsades', kind: 'manual', startRow: 1, value: 3 },
            { id: 'c2', name: 'Diminutions', kind: 'rule', startRow: 4, every: 6, times: 5 },
            { id: 'c3', name: 'Motif', kind: 'follow', startRow: 1, every: 8 },
          ],
        },
        markers: [{ id: 'm1', name: 'Endroit', color: '#bcdcff', symbolId: 'e' }],
        overrides: { '3,4': 'm1', '5,6': null },
        rowMode: 'inverted',
        showRunCounts: false,
      }
      await repository.save(project)
      expect(await repository.get('p1')).toEqual(project)
    })
  })
}
