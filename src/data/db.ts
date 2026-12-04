import Dexie, { type EntityTable } from 'dexie'
import type { Clip, PatternDocument, Stroke } from '../domain/documents'
import type { Project } from '../domain/projects'

export const DEFAULT_DB_NAME = 'knitting'

/** Un PDF du patron : métadonnées + octets d'origine. */
export type StoredDocument = PatternDocument & { readonly data: ArrayBuffer }

/**
 * Base locale (ADR-0002). Chaque évolution du schéma ajoute une `version(n)` avec sa migration
 * `upgrade()` et un test d'ouverture d'une base de la version précédente.
 */
export class KnittingDb extends Dexie {
  readonly projects!: EntityTable<Project, 'id'>
  readonly documents!: EntityTable<StoredDocument, 'id'>
  readonly clips!: EntityTable<Clip, 'id'>
  readonly strokes!: EntityTable<Stroke, 'id'>

  constructor(name: string = DEFAULT_DB_NAME) {
    super(name)
    this.version(1).stores({ projects: 'id, updatedAt' })
    // v2 : PDF des patrons. Ajout pur d'une table, aucune donnée existante n'est touchée.
    this.version(2).stores({ projects: 'id, updatedAt', documents: 'id, projectId' })
    // v3 : captures de zone des PDF. Ajout pur d'une table, aucune donnée existante n'est touchée.
    this.version(3).stores({ projects: 'id, updatedAt', documents: 'id, projectId', clips: 'id, documentId' })
    // v4 : gribouillis sur les PDF. Ajout pur d'une table, aucune donnée existante n'est touchée.
    this.version(4).stores({
      projects: 'id, updatedAt',
      documents: 'id, projectId',
      clips: 'id, documentId',
      strokes: 'id, documentId',
    })
  }
}
