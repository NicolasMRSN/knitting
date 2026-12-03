import Dexie, { type EntityTable } from 'dexie'
import type { Project } from '../domain/projects'

export const DEFAULT_DB_NAME = 'knitting'

/**
 * Base locale (ADR-0002). Chaque évolution du schéma ajoute une `version(n)` avec sa migration
 * `upgrade()` et un test d'ouverture d'une base de la version précédente.
 */
export class KnittingDb extends Dexie {
  readonly projects!: EntityTable<Project, 'id'>

  constructor(name: string = DEFAULT_DB_NAME) {
    super(name)
    this.version(1).stores({ projects: 'id, updatedAt' })
  }
}
