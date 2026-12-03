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

  // Idem pour v2 → v3 : un utilisateur qui a déjà des PDF les garde, et la table des captures est prête.
  it('ouvre une base v2 (projets + PDF) en v3 sans rien perdre, avec une table de captures prête', async () => {
    const name = freshName()
    const project = createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })
    const document = createDocument({ id: 'd1', projectId: 'p1', fileName: 'a.pdf', pageCount: 2, now: 2 })
    const v2 = new Dexie(name)
    v2.version(1).stores({ projects: 'id, updatedAt' })
    v2.version(2).stores({ projects: 'id, updatedAt', documents: 'id, projectId' })
    await v2.table('projects').put(project)
    await v2.table('documents').put({ ...document, data: new Uint8Array([7, 8]).buffer })
    v2.close()

    const db = new KnittingDb(name)
    expect(await new DexieProjectRepository(db).get('p1')).toEqual(project)
    const documents = new DexieDocumentRepository(db)
    expect(await documents.listByProject('p1')).toEqual([document])
    expect([...new Uint8Array((await documents.data('d1')) as ArrayBuffer)]).toEqual([7, 8])
    expect(await documents.listClips('d1')).toEqual([])
    const clip = { id: 'c1', documentId: 'd1', name: 'Torsades', page: 1, region: { x: 0, y: 0, w: 0.5, h: 0.5 }, createdAt: 3 }
    await documents.saveClip(clip)
    expect(await documents.listClips('d1')).toEqual([clip])
  })

  it('retrouve une capture après fermeture et réouverture de la base', async () => {
    const name = freshName()
    const first = new DexieDocumentRepository(new KnittingDb(name))
    const clip = { id: 'c1', documentId: 'd1', name: 'Montage', page: 2, region: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, createdAt: 5 }
    await first.saveClip(clip)
    first.close()
    expect(await new DexieDocumentRepository(new KnittingDb(name)).listClips('d1')).toEqual([clip])
  })

  it('crée un dépôt par défaut sur la base « knitting »', () => {
    const repository = new DexieDocumentRepository()
    expect(repository).toBeInstanceOf(DexieDocumentRepository)
    repository.close()
  })
})
