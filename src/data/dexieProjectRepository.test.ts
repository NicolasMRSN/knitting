import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createProject, createWrittenProject, type Project } from '../domain/projects'
import { KnittingDb } from './db'
import { DexieProjectRepository } from './dexieProjectRepository'
import { describeProjectRepository } from './projectRepositoryContract'

let counter = 0
const freshName = () => `knitting-test-${counter++}`

describeProjectRepository('Dexie (IndexedDB)', () => new DexieProjectRepository(new KnittingDb(freshName())))

describe('base IndexedDB', () => {
  it('retrouve les projets après fermeture et réouverture de la base', async () => {
    const name = freshName()
    const first = new DexieProjectRepository(new KnittingDb(name))
    const project = createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })
    await first.save(project)
    first.close()

    const reopened = new DexieProjectRepository(new KnittingDb(name))
    expect(await reopened.get('p1')).toEqual(project)
  })

  it('range l’ancienne grille unique d’un projet enregistré dans la liste des grilles, à la lecture', async () => {
    const db = new KnittingDb(freshName())
    const written = createWrittenProject({ id: 'w1', name: 'Pull', sections: [], now: 1000 })
    const legacy = { ...written, pageGrid: { documentId: 'd1', page: 2, box: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.5 }, columns: 6, rows: 4 } }
    await db.projects.put(legacy as unknown as Project)
    const repository = new DexieProjectRepository(db)

    const [listed] = await repository.list()
    const fetched = await repository.get('w1')
    expect(fetched).toEqual(listed)
    expect(fetched).not.toHaveProperty('pageGrid')
    expect(fetched?.pageGrids).toMatchObject([{ documentId: 'd1', page: 2, columns: 6, rows: 4, startRow: 1 }])
    expect(fetched?.activeGridId).toBe(fetched?.pageGrids?.[0]?.id)
    repository.close()
  })

  // La migration v1 → v2 (ajout des documents) est testée dans dexieDocumentRepository.test.ts.

  it('crée un dépôt par défaut sur la base « knitting »', () => {
    const repository = new DexieProjectRepository()
    expect(repository).toBeInstanceOf(DexieProjectRepository)
    repository.close()
  })
})
