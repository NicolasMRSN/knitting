import type { Project, ProjectRepository } from '../domain/projects'
import { KnittingDb } from './db'

/** Dépôt de projets dans IndexedDB : une écriture à chaque changement, jamais de perte d'état (CLAUDE.md règle 4). */
export class DexieProjectRepository implements ProjectRepository {
  readonly #db: KnittingDb

  constructor(db: KnittingDb = new KnittingDb()) {
    this.#db = db
  }

  async list(): Promise<readonly Project[]> {
    return this.#db.projects.orderBy('updatedAt').reverse().toArray()
  }

  get(id: string): Promise<Project | undefined> {
    return this.#db.projects.get(id)
  }

  async save(project: Project): Promise<void> {
    await this.#db.projects.put(project)
  }

  async saveMany(projects: readonly Project[]): Promise<void> {
    await this.#db.projects.bulkPut([...projects])
  }

  async remove(id: string): Promise<void> {
    await this.#db.projects.delete(id)
  }

  close(): void {
    this.#db.close()
  }
}
