import type { DocumentRepository, PatternDocument } from '../domain/documents'
import { KnittingDb } from './db'

/** Dépôt de PDF dans IndexedDB : les octets sont stockés tels quels, le PDF d'origine n'est jamais modifié (ADR-0003). */
export class DexieDocumentRepository implements DocumentRepository {
  readonly #db: KnittingDb

  constructor(db: KnittingDb = new KnittingDb()) {
    this.#db = db
  }

  async listByProject(projectId: string): Promise<readonly PatternDocument[]> {
    const rows = await this.#db.documents.where('projectId').equals(projectId).toArray()
    return rows
      .map(({ id, projectId: owner, name, pageCount, addedAt }) => ({ id, projectId: owner, name, pageCount, addedAt }))
      .sort((a, b) => a.addedAt - b.addedAt)
  }

  async add(document: PatternDocument, data: ArrayBuffer): Promise<void> {
    await this.#db.documents.put({ ...document, data })
  }

  async data(id: string): Promise<ArrayBuffer | undefined> {
    return (await this.#db.documents.get(id))?.data
  }

  async remove(id: string): Promise<void> {
    await this.#db.documents.delete(id)
  }

  close(): void {
    this.#db.close()
  }
}
