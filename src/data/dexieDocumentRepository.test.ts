import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it, vi } from 'vitest'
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

  // Idem pour v3 → v4 : projets, PDF et captures sont intacts, et la table des gribouillis est prête.
  it('ouvre une base v3 (projets + PDF + captures) en v4 sans rien perdre, avec une table de traits prête', async () => {
    const name = freshName()
    const project = createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })
    const document = createDocument({ id: 'd1', projectId: 'p1', fileName: 'a.pdf', pageCount: 2, now: 2 })
    const clip = { id: 'c1', documentId: 'd1', name: 'Torsades', page: 1, region: { x: 0, y: 0, w: 0.5, h: 0.5 }, createdAt: 3 }
    const v3 = new Dexie(name)
    v3.version(1).stores({ projects: 'id, updatedAt' })
    v3.version(2).stores({ projects: 'id, updatedAt', documents: 'id, projectId' })
    v3.version(3).stores({ projects: 'id, updatedAt', documents: 'id, projectId', clips: 'id, documentId' })
    await v3.table('projects').put(project)
    await v3.table('documents').put({ ...document, data: new Uint8Array([7, 8]).buffer })
    await v3.table('clips').put(clip)
    v3.close()

    const db = new KnittingDb(name)
    expect(await new DexieProjectRepository(db).get('p1')).toEqual(project)
    const documents = new DexieDocumentRepository(db)
    expect(await documents.listByProject('p1')).toEqual([document])
    expect(await documents.listClips('d1')).toEqual([clip])
    expect(await documents.listStrokes('d1')).toEqual([])
    const stroke = {
      id: 's1',
      documentId: 'd1',
      page: 1,
      kind: 'pen' as const,
      size: 'fine' as const,
      color: '#d3334f',
      points: [{ x: 0.1, y: 0.1 }],
      createdAt: 4,
    }
    await documents.saveStroke(stroke)
    expect(await documents.listStrokes('d1')).toEqual([stroke])
  })

  it('retrouve un trait après fermeture et réouverture de la base', async () => {
    const name = freshName()
    const first = new DexieDocumentRepository(new KnittingDb(name))
    const stroke = {
      id: 's1',
      documentId: 'd1',
      page: 3,
      kind: 'highlighter' as const,
      size: 'thick' as const,
      color: '#f2b705',
      points: [{ x: 0.2, y: 0.3 }, { x: 0.6, y: 0.3 }],
      createdAt: 9,
    }
    await first.saveStroke(stroke)
    first.close()
    expect(await new DexieDocumentRepository(new KnittingDb(name)).listStrokes('d1')).toEqual([stroke])
  })

  // Idem pour v4 → v5 : les octets des PDF passent dans leur propre table, sans rien perdre ni changer.
  describe('migration v4 → v5 (octets des PDF à part)', () => {
    const project = createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })
    const first = createDocument({ id: 'd1', projectId: 'p1', fileName: 'a.pdf', pageCount: 2, now: 2 })
    const second = createDocument({ id: 'd2', projectId: 'p1', fileName: 'b.pdf', pageCount: 5, now: 3 })
    const clip = { id: 'c1', documentId: 'd1', name: 'Torsades', page: 1, region: { x: 0, y: 0, w: 0.5, h: 0.5 }, createdAt: 3 }

    async function v4Database() {
      const name = freshName()
      const v4 = new Dexie(name)
      v4.version(1).stores({ projects: 'id, updatedAt' })
      v4.version(2).stores({ projects: 'id, updatedAt', documents: 'id, projectId' })
      v4.version(3).stores({ projects: 'id, updatedAt', documents: 'id, projectId', clips: 'id, documentId' })
      v4.version(4).stores({ projects: 'id, updatedAt', documents: 'id, projectId', clips: 'id, documentId', strokes: 'id, documentId' })
      await v4.table('projects').put(project)
      await v4.table('documents').put({ ...first, data: new Uint8Array([7, 8]).buffer })
      await v4.table('documents').put({ ...second, data: new Uint8Array([9]).buffer })
      await v4.table('clips').put(clip)
      v4.close()
      return name
    }

    it('garde les PDF, leurs octets et leurs captures ; la liste ne porte plus les octets', async () => {
      const db = new KnittingDb(await v4Database())
      const documents = new DexieDocumentRepository(db)
      expect(await new DexieProjectRepository(db).get('p1')).toEqual(project)
      expect(await documents.listByProject('p1')).toEqual([first, second])
      expect([...new Uint8Array((await documents.data('d1')) as ArrayBuffer)]).toEqual([7, 8])
      expect([...new Uint8Array((await documents.data('d2')) as ArrayBuffer)]).toEqual([9])
      expect(await documents.listClips('d1')).toEqual([clip])
      expect(await db.documents.toArray()).toEqual([first, second])
      expect(await db.documentData.count()).toBe(2)
    })

    it('supprime un PDF avec ses octets, et rend les octets d’un PDF ajouté ensuite', async () => {
      const db = new KnittingDb(await v4Database())
      const documents = new DexieDocumentRepository(db)
      await documents.remove('d1')
      expect(await documents.data('d1')).toBeUndefined()
      expect(await db.documentData.count()).toBe(1)
      const added = createDocument({ id: 'd3', projectId: 'p1', fileName: 'c.pdf', pageCount: 1, now: 4 })
      await documents.add(added, new Uint8Array([4, 2]).buffer)
      expect([...new Uint8Array((await documents.data('d3')) as ArrayBuffer)]).toEqual([4, 2])
      expect(await db.documents.get('d3')).toEqual(added)
    })
  })

  it('n’écrit jamais un PDF sans ses octets, ni des octets sans PDF (écriture interrompue)', async () => {
    const db = new KnittingDb(freshName())
    const documents = new DexieDocumentRepository(db)
    const document = createDocument({ id: 'd1', projectId: 'p1', fileName: 'a.pdf', pageCount: 1, now: 1 })
    const failing = vi.spyOn(db.documentData, 'put').mockRejectedValueOnce(new Error('quota'))
    await expect(documents.add(document, new ArrayBuffer(1))).rejects.toThrow('quota')
    failing.mockRestore()
    expect(await documents.listByProject('p1')).toEqual([])
    expect(await db.documentData.count()).toBe(0)
  })

  it('crée un dépôt par défaut sur la base « knitting »', () => {
    const repository = new DexieDocumentRepository()
    expect(repository).toBeInstanceOf(DexieDocumentRepository)
    repository.close()
  })
})
