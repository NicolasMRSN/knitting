import type { Project, ProjectRepository } from '../domain/projects'

/**
 * Dépôt en mémoire : sert aux tests et de secours quand IndexedDB est indisponible
 * (navigation privée, stockage bloqué). Rien n'y survit au rechargement.
 */
export class MemoryProjectRepository implements ProjectRepository {
  readonly #projects = new Map<string, Project>()

  async list(): Promise<readonly Project[]> {
    return [...this.#projects.values()]
      .map((project) => structuredClone(project))
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async get(id: string): Promise<Project | undefined> {
    const project = this.#projects.get(id)
    return project && structuredClone(project)
  }

  async save(project: Project): Promise<void> {
    this.#projects.set(project.id, structuredClone(project))
  }

  async saveMany(projects: readonly Project[]): Promise<void> {
    for (const project of projects) await this.save(project)
  }

  async remove(id: string): Promise<void> {
    this.#projects.delete(id)
  }
}
