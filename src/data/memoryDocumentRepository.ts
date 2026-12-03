import type { DocumentRepository, PatternDocument } from '../domain/documents'

/**
 * Dépôt en mémoire : sert aux tests et de secours quand IndexedDB est indisponible
 * (navigation privée, stockage bloqué). Rien n'y survit au rechargement.
 */
export class MemoryDocumentRepository implements DocumentRepository {
  readonly #documents = new Map<string, { document: PatternDocument; data: ArrayBuffer }>()

  async listByProject(projectId: string): Promise<readonly PatternDocument[]> {
    return [...this.#documents.values()]
      .filter(({ document }) => document.projectId === projectId)
      .map(({ document }) => ({ ...document }))
      .sort((a, b) => a.addedAt - b.addedAt)
  }

  async add(document: PatternDocument, data: ArrayBuffer): Promise<void> {
    this.#documents.set(document.id, { document: { ...document }, data: data.slice(0) })
  }

  async data(id: string): Promise<ArrayBuffer | undefined> {
    return this.#documents.get(id)?.data.slice(0)
  }

  async remove(id: string): Promise<void> {
    this.#documents.delete(id)
  }
}
