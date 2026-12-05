import type { Clip, DocumentRepository, PatternDocument, Stroke } from '../domain/documents'
import { KnittingDb } from './db'

/** Dépôt de PDF dans IndexedDB : les octets sont stockés tels quels, le PDF d'origine n'est jamais modifié (ADR-0003). */
export class DexieDocumentRepository implements DocumentRepository {
  readonly #db: KnittingDb

  constructor(db: KnittingDb = new KnittingDb()) {
    this.#db = db
  }

  async listByProject(projectId: string): Promise<readonly PatternDocument[]> {
    const rows = await this.#db.documents.where('projectId').equals(projectId).toArray()
    return rows.sort((a, b) => a.addedAt - b.addedAt)
  }

  async add(document: PatternDocument, data: ArrayBuffer): Promise<void> {
    // Une seule transaction : jamais un PDF sans ses octets, ni des octets sans PDF si l'écriture est interrompue.
    await this.#db.transaction('rw', this.#db.documents, this.#db.documentData, async () => {
      await this.#db.documentData.put({ id: document.id, data })
      await this.#db.documents.put(document)
    })
  }

  async data(id: string): Promise<ArrayBuffer | undefined> {
    return (await this.#db.documentData.get(id))?.data
  }

  async hasDocument(id: string): Promise<boolean> {
    return (await this.#db.documents.where('id').equals(id).count()) > 0
  }

  async remove(id: string): Promise<void> {
    // Une seule transaction : jamais de captures ni de traits orphelins si l'écriture est interrompue.
    await this.#db.transaction('rw', this.#db.documents, this.#db.documentData, this.#db.clips, this.#db.strokes, async () => {
      await this.#db.documents.delete(id)
      await this.#db.documentData.delete(id)
      await this.#db.clips.where('documentId').equals(id).delete()
      await this.#db.strokes.where('documentId').equals(id).delete()
    })
  }

  async listClips(documentId: string): Promise<readonly Clip[]> {
    const rows = await this.#db.clips.where('documentId').equals(documentId).toArray()
    return rows.sort((a, b) => a.createdAt - b.createdAt)
  }

  async saveClip(clip: Clip): Promise<void> {
    await this.#db.clips.put(clip)
  }

  async removeClip(id: string): Promise<void> {
    await this.#db.clips.delete(id)
  }

  async hasClip(id: string): Promise<boolean> {
    return (await this.#db.clips.where('id').equals(id).count()) > 0
  }

  async listStrokes(documentId: string): Promise<readonly Stroke[]> {
    const rows = await this.#db.strokes.where('documentId').equals(documentId).toArray()
    return rows.sort((a, b) => a.createdAt - b.createdAt)
  }

  async saveStroke(stroke: Stroke): Promise<void> {
    await this.#db.strokes.put(stroke)
  }

  async removeStroke(id: string): Promise<void> {
    await this.#db.strokes.delete(id)
  }

  async hasStroke(id: string): Promise<boolean> {
    return (await this.#db.strokes.where('id').equals(id).count()) > 0
  }

  async clearPage(documentId: string, page: number): Promise<void> {
    await this.#db.strokes.where('documentId').equals(documentId).filter((stroke) => stroke.page === page).delete()
  }

  close(): void {
    this.#db.close()
  }
}
