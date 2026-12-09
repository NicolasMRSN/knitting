import { migrateProject, type LegacyProject, type Project, type ProjectRepository } from '../domain/projects'
import { KnittingDb } from './db'

/** Un projet écrit avant les grilles multiples (une seule `pageGrid`) est rangé à la lecture ; l'écriture suivante enregistre la forme à jour. */
const upgraded = (stored: Project): Project => migrateProject(stored as LegacyProject)

/** Dépôt de projets dans IndexedDB : une écriture à chaque changement, jamais de perte d'état (CLAUDE.md règle 4). */
export class DexieProjectRepository implements ProjectRepository {
  readonly #db: KnittingDb

  constructor(db: KnittingDb = new KnittingDb()) {
    this.#db = db
  }

  async list(): Promise<readonly Project[]> {
    const stored = await this.#db.projects.orderBy('updatedAt').reverse().toArray()
    return stored.map(upgraded)
  }

  async get(id: string): Promise<Project | undefined> {
    const stored = await this.#db.projects.get(id)
    return stored && upgraded(stored)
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
