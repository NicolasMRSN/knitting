import { describe, expect, it } from 'vitest'
import type { Clip, PatternDocument, Stroke } from '../domain/documents'
import { createProject } from '../domain/projects'
import { exportAttachments, importAttachments } from './backupAttachments'
import { MemoryDocumentRepository } from './memoryDocumentRepository'

const project = (id: string) => createProject({ id, name: id, totalRows: 10, totalStitches: 10, now: 1 })
const pdf = (text: string): ArrayBuffer => new TextEncoder().encode(`%PDF-1.7 ${text}`).buffer
const document = (id: string, projectId: string, addedAt = 1): PatternDocument => ({
  id,
  projectId,
  name: id,
  pageCount: 3,
  addedAt,
})
const clip = (id: string, documentId: string, createdAt = 1): Clip => ({
  id,
  documentId,
  name: id,
  page: 1,
  region: { x: 0, y: 0, w: 0.5, h: 0.5 },
  createdAt,
})
const text = (buffer: ArrayBuffer | undefined): string => new TextDecoder().decode(buffer as ArrayBuffer)

async function seeded(): Promise<MemoryDocumentRepository> {
  const repository = new MemoryDocumentRepository()
  await repository.add(document('d1', 'p1', 1), pdf('un'))
  await repository.add(document('d2', 'p1', 2), pdf('deux'))
  await repository.add(document('autre', 'p2', 3), pdf('autre projet'))
  await repository.saveClip(clip('c1', 'd1', 10))
  await repository.saveClip(clip('c2', 'd2', 11))
  await repository.saveClip(clip('c3', 'autre', 12))
  return repository
}

describe('exportAttachments', () => {
  it('ne prend que les PDF et les captures des projets exportés', async () => {
    const attachments = await exportAttachments([project('p1')], await seeded())
    expect(attachments.documents.map(({ document: d }) => d.id)).toEqual(['d1', 'd2'])
    expect(attachments.clips.map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(text(attachments.documents[1]?.data)).toBe('%PDF-1.7 deux')
  })

  it('exporte tous les projets demandés', async () => {
    const attachments = await exportAttachments([project('p1'), project('p2')], await seeded())
    expect(attachments.documents).toHaveLength(3)
    expect(attachments.clips).toHaveLength(3)
  })

  it('renvoie des listes vides sans PDF', async () => {
    expect(await exportAttachments([project('p1')], new MemoryDocumentRepository())).toEqual({ documents: [], clips: [], strokes: [] })
    expect(await exportAttachments([], await seeded())).toEqual({ documents: [], clips: [], strokes: [] })
  })

  it('saute un PDF dont les octets manquent au lieu de bloquer toute la sauvegarde', async () => {
    const repository = await seeded()
    const readData = repository.data.bind(repository)
    repository.data = async (id) => (id === 'd1' ? undefined : readData(id))
    const attachments = await exportAttachments([project('p1')], repository)
    expect(attachments.documents.map(({ document: d }) => d.id)).toEqual(['d2'])
    // Une capture sans son PDF ne serait pas importable : elle part avec lui.
    expect(attachments.clips.map((c) => c.id)).toEqual(['c2'])
  })
})

describe('importAttachments', () => {
  const incoming = {
    documents: [
      { document: document('d1', 'p1'), data: pdf('un') },
      { document: document('d2', 'p1', 2), data: pdf('deux') },
    ],
    clips: [clip('c1', 'd1'), clip('c2', 'd2')],
    strokes: [],
  }

  it('ajoute les PDF et les captures qui manquent, et les compte', async () => {
    const repository = new MemoryDocumentRepository()
    expect(await importAttachments(incoming, repository)).toEqual({ documentsAdded: 2, clipsAdded: 2, strokesAdded: 0 })
    expect((await repository.listByProject('p1')).map((d) => d.id)).toEqual(['d1', 'd2'])
    expect(text(await repository.data('d2'))).toBe('%PDF-1.7 deux')
    expect((await repository.listClips('d1')).map((c) => c.id)).toEqual(['c1'])
  })

  it('ne remplace jamais ce que le téléphone a déjà (l’existant l’emporte)', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.add(document('d1', 'p1'), pdf('local'))
    await repository.saveClip({ ...clip('c1', 'd1'), name: 'Renommée ici' })
    expect(await importAttachments(incoming, repository)).toEqual({ documentsAdded: 1, clipsAdded: 1, strokesAdded: 0 })
    expect(text(await repository.data('d1'))).toBe('%PDF-1.7 local')
    expect((await repository.listClips('d1')).map((c) => c.name)).toEqual(['Renommée ici'])
  })

  it('complète les captures d’un PDF déjà présent', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.add(document('d1', 'p1'), pdf('un'))
    await repository.add(document('d2', 'p1', 2), pdf('deux'))
    expect(await importAttachments(incoming, repository)).toEqual({ documentsAdded: 0, clipsAdded: 2, strokesAdded: 0 })
  })

  it('est idempotent : un second import n’ajoute rien', async () => {
    const repository = new MemoryDocumentRepository()
    await importAttachments(incoming, repository)
    expect(await importAttachments(incoming, repository)).toEqual({ documentsAdded: 0, clipsAdded: 0, strokesAdded: 0 })
    expect(await repository.listClips('d1')).toHaveLength(1)
  })

  it('ne fait rien sans pièces jointes', async () => {
    const repository = new MemoryDocumentRepository()
    expect(await importAttachments({ documents: [], clips: [], strokes: [] }, repository)).toEqual({ documentsAdded: 0, clipsAdded: 0, strokesAdded: 0 })
  })

  it('laisse remonter une erreur de stockage (l’appelant l’affiche)', async () => {
    const repository = new MemoryDocumentRepository()
    repository.add = async () => {
      throw new Error('quota')
    }
    await expect(importAttachments(incoming, repository)).rejects.toThrow('quota')
  })

  // Un fichier retouché à la main (ou une collision d'identifiants) ne doit jamais écraser, déplacer
  // ou rattacher ce qui appartient à un autre projet : l'existant l'emporte, partout.
  describe('collisions avec des données d’un autre projet', () => {
    it('ne remplace pas un PDF local de même identifiant rattaché à un autre projet', async () => {
      const repository = new MemoryDocumentRepository()
      await repository.add(document('d1', 'autre-projet'), pdf('local'))
      const result = await importAttachments(incoming, repository)
      expect(result.documentsAdded).toBe(1) // seul d2
      expect(text(await repository.data('d1'))).toBe('%PDF-1.7 local')
      expect((await repository.listByProject('autre-projet')).map((d) => d.id)).toEqual(['d1'])
      expect(await repository.listByProject('p1')).toHaveLength(1)
    })

    it('n’accroche pas les captures du fichier au PDF local qui porte le même identifiant', async () => {
      const repository = new MemoryDocumentRepository()
      await repository.add(document('d1', 'autre-projet'), pdf('local'))
      await importAttachments(incoming, repository)
      expect(await repository.listClips('d1')).toEqual([])
      expect((await repository.listClips('d2')).map((c) => c.id)).toEqual(['c2'])
    })

    it('ne déplace pas une capture locale de même identifiant portée par un autre PDF', async () => {
      const repository = new MemoryDocumentRepository()
      await repository.add(document('autre', 'p2'), pdf('autre'))
      await repository.saveClip({ ...clip('c1', 'autre'), name: 'À moi' })
      const result = await importAttachments(incoming, repository)
      expect(result.clipsAdded).toBe(1) // seul c2
      expect(await repository.listClips('d1')).toEqual([])
      expect((await repository.listClips('autre')).map((c) => c.name)).toEqual(['À moi'])
    })
  })
})

describe('gribouillis (traits) dans les pièces jointes', () => {
  const stroke = (id: string, documentId: string, createdAt = 1): Stroke => ({
    id,
    documentId,
    page: 1,
    kind: 'pen',
    size: 'fine',
    color: '#d3334f',
    points: [{ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.4 }],
    createdAt,
  })

  it('exporte les traits des PDF exportés, et d’eux seuls', async () => {
    const repository = await seeded()
    await repository.saveStroke(stroke('s1', 'd1', 10))
    await repository.saveStroke(stroke('s2', 'd2', 11))
    await repository.saveStroke(stroke('s3', 'autre', 12))
    const attachments = await exportAttachments([project('p1')], repository)
    expect(attachments.strokes.map((s) => s.id)).toEqual(['s1', 's2'])
  })

  it('n’exporte pas les traits d’un PDF dont les octets manquent', async () => {
    const repository = await seeded()
    await repository.saveStroke(stroke('s1', 'd1', 10))
    repository.data = async (id) => (id === 'd1' ? undefined : new TextEncoder().encode('%PDF-1.7').buffer)
    const attachments = await exportAttachments([project('p1')], repository)
    expect(attachments.strokes).toEqual([])
  })

  it('importe les traits des PDF du projet, sans doublon ni écrasement', async () => {
    const repository = new MemoryDocumentRepository()
    const incoming = {
      documents: [{ document: document('d1', 'p1'), data: pdf('un') }],
      clips: [],
      strokes: [stroke('s1', 'd1'), stroke('s2', 'd1')],
    }
    expect(await importAttachments(incoming, repository)).toEqual({ documentsAdded: 1, clipsAdded: 0, strokesAdded: 2 })
    expect(await importAttachments(incoming, repository)).toEqual({ documentsAdded: 0, clipsAdded: 0, strokesAdded: 0 })
    expect(await repository.listStrokes('d1')).toHaveLength(2)
  })

  it('n’accroche pas un trait à un PDF d’un autre projet (collision d’identifiants)', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.add(document('d1', 'autre-projet'), pdf('local'))
    const incoming = {
      documents: [{ document: document('d1', 'p1'), data: pdf('importé') }],
      clips: [],
      strokes: [stroke('s1', 'd1')],
    }
    expect(await importAttachments(incoming, repository)).toEqual({ documentsAdded: 0, clipsAdded: 0, strokesAdded: 0 })
    expect(await repository.listStrokes('d1')).toEqual([])
  })

  it('garde le trait local quand un trait importé porte le même identifiant', async () => {
    const repository = new MemoryDocumentRepository()
    await repository.add(document('d1', 'p1'), pdf('un'))
    await repository.saveStroke({ ...stroke('s1', 'd1'), color: '#2b6cb0' })
    const incoming = { documents: [], clips: [], strokes: [stroke('s1', 'd1')] }
    await importAttachments({ ...incoming, documents: [{ document: document('d1', 'p1'), data: pdf('un') }] }, repository)
    expect((await repository.listStrokes('d1'))[0]?.color).toBe('#2b6cb0')
  })
})
