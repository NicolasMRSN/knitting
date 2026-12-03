import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { createDocument } from '../domain/documents'
import { createProject } from '../domain/projects'
import { KnittingDb } from './db'
import { DexieDocumentRepository } from './dexieDocumentRepository'
import { DexieProjectRepository } from './dexieProjectRepository'
import { describeDocumentRepository } from './documentRepositoryContract'

let counter = 0
const freshName = () => `knitting-docs-test-${counter++}`

describeDocumentRepository('Dexie (IndexedDB)', () => new DexieDocumentRepository(new KnittingDb(freshName())))

describe('base IndexedDB — documents', () => {
  it('retrouve un PDF après fermeture et réouverture de la base', async () => {
    const name = freshName()
    const first = new DexieDocumentRepository(new KnittingDb(name))
    const document = createDocument({ id: 'd1', projectId: 'p1', fileName: 'chale.pdf', pageCount: 4, now: 1 })
    await first.add(document, new Uint8Array([1, 2, 3]).buffer)
    first.close()

    const reopened = new DexieDocumentRepository(new KnittingDb(name))
    expect(await reopened.listByProject('p1')).toEqual([document])
    expect([...new Uint8Array((await reopened.data('d1')) as ArrayBuffer)]).toEqual([1, 2, 3])
  })

  // Règle 4 de CLAUDE.md : une migration de schéma ne perd jamais rien.
  it('ouvre une base v1 (projets seuls) en v2 sans rien perdre, avec une table de documents prête', async () => {
    const name = freshName()
    const project = createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })
    const v1 = new Dexie(name)
    v1.version(1).stores({ projects: 'id, updatedAt' })
    await v1.table('projects').put(project)
    v1.close()

    const db = new KnittingDb(name)
    expect(await new DexieProjectRepository(db).get('p1')).toEqual(project)
    const documents = new DexieDocumentRepository(db)
    expect(await documents.listByProject('p1')).toEqual([])
    await documents.add(createDocument({ id: 'd1', projectId: 'p1', fileName: 'a.pdf', pageCount: 1, now: 2 }), new ArrayBuffer(1))
    expect(await documents.listByProject('p1')).toHaveLength(1)
  })

  it('crée un dépôt par défaut sur la base « knitting »', () => {
    const repository = new DexieDocumentRepository()
    expect(repository).toBeInstanceOf(DexieDocumentRepository)
    repository.close()
  })
})
