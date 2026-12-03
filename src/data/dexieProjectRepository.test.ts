import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createProject } from '../domain/projects'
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

  // La migration v1 → v2 (ajout des documents) est testée dans dexieDocumentRepository.test.ts.

  it('crée un dépôt par défaut sur la base « knitting »', () => {
    const repository = new DexieProjectRepository()
    expect(repository).toBeInstanceOf(DexieProjectRepository)
    repository.close()
  })
})
