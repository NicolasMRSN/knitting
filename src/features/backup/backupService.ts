import { parseBackup, serializeBackup, willExceedBackupLimit } from '../../data/backup'
import { exportAttachments, importAttachments, type ImportedAttachments } from '../../data/backupAttachments'
import type { DocumentRepository } from '../../domain/documents'
import { mergeProjects, type Project, type ProjectRepository } from '../../domain/projects'
import { backupFileName } from '../../domain/sync'

/**
 * La sauvegarde JSON (ADR-0005), hors de tout écran : l'export et l'importation à la main, la
 * sauvegarde Dropbox et sa restauration passent par les mêmes deux fonctions, donc avec les mêmes
 * règles — l'existant l'emporte, on n'ajoute que ce qui manque.
 */

export interface Message {
  readonly kind: 'ok' | 'error'
  readonly text: string
}

export const EXPORT_TOO_LARGE =
  "Cette sauvegarde serait trop volumineuse pour être réimportée : retirez des PDF du projet avant d'exporter."
export const EXPORT_UNREADABLE = "Impossible d'exporter la sauvegarde : lecture du stockage impossible."
const ATTACHMENTS_NOT_SAVED =
  "Les projets sont importés, mais les PDF n'ont pas pu être enregistrés : l'espace de stockage est peut-être plein."
const IMPORT_FAILED = "Impossible d'importer cette sauvegarde : l'appareil n'a pas pu l'enregistrer."

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`

export interface BackupDependencies {
  readonly repository: ProjectRepository
  readonly documentRepository: DocumentRepository
  /** Projet affiché : pris en compte même si son écriture est encore en file. */
  readonly live?: Project
}

export type BackupFile =
  | { readonly ok: true; readonly json: string; readonly filename: string; readonly counts: string; readonly message: string }
  | { readonly ok: false; readonly error: string }

/** Tout ce qu'il faut pour restaurer : les projets, leurs PDF, captures et gribouillis. */
export async function createBackupFile({ repository, documentRepository, live }: BackupDependencies, now: number): Promise<BackupFile> {
  try {
    const { projects } = mergeProjects(await repository.list(), live ? [live] : [])
    const attachments = await exportAttachments(projects, documentRepository)
    if (willExceedBackupLimit(attachments)) return { ok: false, error: EXPORT_TOO_LARGE }
    const parts = [plural(projects.length, 'projet', 'projets')]
    if (attachments.documents.length > 0) parts.push(`${attachments.documents.length} PDF`)
    const counts = parts.join(', ')
    return {
      ok: true,
      json: serializeBackup(projects, now, attachments),
      filename: backupFileName(now),
      counts,
      message: `Sauvegarde exportée (${counts}).`,
    }
  } catch {
    return { ok: false, error: EXPORT_UNREADABLE }
  }
}

function summary(added: number, updated: number, kept: number, attachments: ImportedAttachments): string {
  const parts = [
    added > 0 && plural(added, 'projet ajouté', 'projets ajoutés'),
    updated > 0 && `${updated} mis à jour`,
    kept > 0 && plural(kept, 'conservé', 'conservés'),
    attachments.documentsAdded > 0 && plural(attachments.documentsAdded, 'PDF ajouté', 'PDF ajoutés'),
    attachments.clipsAdded > 0 && plural(attachments.clipsAdded, 'capture ajoutée', 'captures ajoutées'),
    attachments.strokesAdded > 0 && plural(attachments.strokesAdded, 'gribouillis ajouté', 'gribouillis ajoutés'),
  ].filter(Boolean)
  return `Sauvegarde importée : ${parts.join(', ') || 'aucun projet dans ce fichier'}.`
}

export interface RestoreResult {
  readonly message: Message
  /** Le projet le plus récent parmi ceux que l'importation a changés : à afficher. */
  readonly imported: Project | null
  /** Des PDF ou captures ont pu être ajoutés : l'écran doit les relire. */
  readonly attachmentsChanged: boolean
}

/** Fusionne le texte d'une sauvegarde avec ce qu'il y a sur l'appareil, sans jamais écraser plus récent. */
export async function restoreBackup(text: string, { repository, documentRepository, live }: BackupDependencies): Promise<RestoreResult> {
  const failed = (error: string): RestoreResult => ({ message: { kind: 'error', text: error }, imported: null, attachmentsChanged: false })
  try {
    const parsed = parseBackup(text)
    if (!parsed.ok) return failed(parsed.error)
    // Le projet affiché peut être plus récent que la base (tap pas encore écrit) : il fait partie du local.
    const local = mergeProjects(await repository.list(), live ? [live] : []).projects
    const merged = mergeProjects(local, parsed.projects)
    // On n'écrit que ce qui change : réécrire le reste depuis cet instantané écraserait un tap plus récent.
    let imported: Project | null = null
    if (merged.changed.length > 0) {
      await repository.saveMany(merged.changed)
      imported = merged.changed.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a))
    }
    let attachments: ImportedAttachments
    try {
      attachments = await importAttachments(parsed, documentRepository)
    } catch {
      // Des PDF ont pu être ajoutés avant l'échec : l'écran les relit dans tous les cas.
      return { message: { kind: 'error', text: ATTACHMENTS_NOT_SAVED }, imported, attachmentsChanged: true }
    }
    return {
      message: { kind: 'ok', text: summary(merged.added, merged.updated, merged.kept, attachments) },
      imported,
      attachmentsChanged: attachments.documentsAdded + attachments.clipsAdded + attachments.strokesAdded > 0,
    }
  } catch {
    return failed(IMPORT_FAILED)
  }
}
