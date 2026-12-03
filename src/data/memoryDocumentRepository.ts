import type { Clip, DocumentRepository, PatternDocument } from '../domain/documents'

/**
 * Dépôt en mémoire : sert aux tests et de secours quand IndexedDB est indisponible
 * (navigation privée, stockage bloqué). Rien n'y survit au rechargement.
 */
export class MemoryDocumentRepository implements DocumentRepository {
  readonly #documents = new Map<string, { document: PatternDocument; data: ArrayBuffer }>()
  readonly #clips = new Map<string, Clip>()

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

  async hasDocument(id: string): Promise<boolean> {
    return this.#documents.has(id)
  }

  async remove(id: string): Promise<void> {
    this.#documents.delete(id)
    for (const clip of this.#clips.values()) if (clip.documentId === id) this.#clips.delete(clip.id)
  }

  async listClips(documentId: string): Promise<readonly Clip[]> {
    return [...this.#clips.values()]
      .filter((clip) => clip.documentId === documentId)
      .map((clip) => structuredClone(clip))
      .sort((a, b) => a.createdAt - b.createdAt)
  }

  async saveClip(clip: Clip): Promise<void> {
    this.#clips.set(clip.id, structuredClone(clip))
  }

  async removeClip(id: string): Promise<void> {
    this.#clips.delete(id)
  }

  async hasClip(id: string): Promise<boolean> {
    return this.#clips.has(id)
  }
}
