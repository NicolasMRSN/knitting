import type { DocumentRepository } from '../domain/documents'
import type { ProjectRepository } from '../domain/projects'
import { DexieDocumentRepository } from './dexieDocumentRepository'
import { DexieProjectRepository } from './dexieProjectRepository'
import { MemoryDocumentRepository } from './memoryDocumentRepository'
import { MemoryProjectRepository } from './memoryProjectRepository'

/** Même règle pour les PDF : IndexedDB si possible, sinon la mémoire. */
export function createDefaultDocumentRepository(): DocumentRepository {
  return typeof indexedDB === 'undefined' ? new MemoryDocumentRepository() : new DexieDocumentRepository()
}

/** IndexedDB quand le navigateur en a une ; sinon la mémoire (le suivi marche, mais sans reprise). */
export function createDefaultRepository(): ProjectRepository {
  return typeof indexedDB === 'undefined' ? new MemoryProjectRepository() : new DexieProjectRepository()
}
