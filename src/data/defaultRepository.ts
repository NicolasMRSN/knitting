import type { ProjectRepository } from '../domain/projects'
import { DexieProjectRepository } from './dexieProjectRepository'
import { MemoryProjectRepository } from './memoryProjectRepository'

/** IndexedDB quand le navigateur en a une ; sinon la mémoire (le suivi marche, mais sans reprise). */
export function createDefaultRepository(): ProjectRepository {
  return typeof indexedDB === 'undefined' ? new MemoryProjectRepository() : new DexieProjectRepository()
}
