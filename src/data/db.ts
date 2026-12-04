import Dexie, { type EntityTable } from 'dexie'
import type { Clip, PatternDocument, Stroke } from '../domain/documents'
import type { Project } from '../domain/projects'

export const DEFAULT_DB_NAME = 'knitting'

/** Les octets d'origine d'un PDF, à part de ses métadonnées : lister les PDF d'un projet ne relit pas les fichiers. */
export interface StoredDocumentData {
  readonly id: string
  readonly data: ArrayBuffer
}

/**
 * Base locale (ADR-0002). Chaque évolution du schéma ajoute une `version(n)` avec sa migration
 * `upgrade()` et un test d'ouverture d'une base de la version précédente.
 */
export class KnittingDb extends Dexie {
  readonly projects!: EntityTable<Project, 'id'>
  readonly documents!: EntityTable<PatternDocument, 'id'>
  readonly documentData!: EntityTable<StoredDocumentData, 'id'>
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
    // v5 : les octets des PDF quittent la table des documents pour la leur. Chaque PDF est déplacé tel quel,
    // un à la fois (jamais tous en mémoire), dans la transaction de mise à jour : rien n'est perdu si elle échoue.
    this.version(5)
      .stores({
        projects: 'id, updatedAt',
        documents: 'id, projectId',
        documentData: 'id',
        clips: 'id, documentId',
        strokes: 'id, documentId',
      })
      .upgrade(async (transaction) => {
        const rows = transaction.table('documents')
        const bytes = transaction.table('documentData')
        for (const id of await rows.toCollection().primaryKeys()) {
          const row = await rows.get(id)
          if (!row) continue
          const { data, ...document } = row as PatternDocument & { data?: ArrayBuffer }
          if (data !== undefined) await bytes.put({ id, data })
          await rows.put(document)
        }
      })
  }
}
