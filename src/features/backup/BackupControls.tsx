import { useRef, useState, type ChangeEvent } from 'react'
import { BACKUP_TOO_LARGE, MAX_BACKUP_CHARS, parseBackup, serializeBackup, willExceedBackupLimit } from '../../data/backup'
import { exportAttachments, importAttachments, type ImportedAttachments } from '../../data/backupAttachments'
import type { DocumentRepository } from '../../domain/documents'
import { mergeProjects, type Project, type ProjectRepository } from '../../domain/projects'

interface BackupControlsProps {
  readonly repository: ProjectRepository
  /** PDF du patron et captures de zone : ils partent et reviennent avec la sauvegarde. */
  readonly documentRepository: DocumentRepository
  /** Projet affiché : exporté même si son écriture est encore en file. */
  readonly project: Project
  /** Appelé avec le projet à afficher après une importation qui a changé quelque chose. */
  readonly onImported: (project: Project) => void
  /** Appelé quand l'importation a touché aux PDF ou aux captures : l'écran doit les relire. */
  readonly onAttachmentsImported: () => void
}

type Message = { readonly kind: 'ok' | 'error'; readonly text: string }

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`

const EXPORT_TOO_LARGE =
  "Cette sauvegarde serait trop volumineuse pour être réimportée : retirez des PDF du projet avant d'exporter."
const ATTACHMENTS_NOT_SAVED =
  "Les projets sont importés, mais les PDF n'ont pas pu être enregistrés : l'espace de stockage est peut-être plein."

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

const REVOKE_DELAY_MS = 10_000

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  // Safari/iOS peut perdre le téléchargement si l'URL est révoquée tout de suite.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}

/**
 * Export / import JSON, toujours disponible (CLAUDE.md règle 4, ADR-0005) : sur iPhone, le fichier
 * peut être rangé dans iCloud Drive depuis la feuille de partage, sans API iCloud.
 */
export function BackupControls({
  repository,
  documentRepository,
  project,
  onImported,
  onAttachmentsImported,
}: BackupControlsProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<Message | null>(null)

  const handleExport = async () => {
    try {
      const { projects } = mergeProjects(await repository.list(), [project])
      const attachments = await exportAttachments(projects, documentRepository)
      if (willExceedBackupLimit(attachments)) {
        setMessage({ kind: 'error', text: EXPORT_TOO_LARGE })
        return
      }
      const now = Date.now()
      const day = new Date(now).toISOString().slice(0, 10)
      const json = serializeBackup(projects, now, attachments)
      download(new Blob([json], { type: 'application/json' }), `knitting-sauvegarde-${day}.json`)
      const counts = [plural(projects.length, 'projet', 'projets')]
      if (attachments.documents.length > 0) counts.push(`${attachments.documents.length} PDF`)
      setMessage({ kind: 'ok', text: `Sauvegarde exportée (${counts.join(', ')}).` })
    } catch {
      setMessage({ kind: 'error', text: "Impossible d'exporter la sauvegarde : lecture du stockage impossible." })
    }
  }

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = '' // permet de rechoisir le même fichier
    if (!file) return
    if (file.size > MAX_BACKUP_CHARS) {
      setMessage({ kind: 'error', text: BACKUP_TOO_LARGE })
      return
    }
    try {
      const parsed = parseBackup(await file.text())
      if (!parsed.ok) {
        setMessage({ kind: 'error', text: parsed.error })
        return
      }
      // Le projet affiché peut être plus récent que la base (tap pas encore écrit) : il fait partie du local.
      const local = mergeProjects(await repository.list(), [project]).projects
      const merged = mergeProjects(local, parsed.projects)
      // On n'écrit que ce qui change : réécrire le reste depuis cet instantané écraserait un tap plus récent.
      if (merged.changed.length > 0) {
        await repository.saveMany(merged.changed)
        onImported(merged.changed.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a)))
      }
      let attachments: ImportedAttachments
      try {
        attachments = await importAttachments(parsed, documentRepository)
      } catch {
        // Des PDF ont pu être ajoutés avant l'échec : l'écran les relit dans tous les cas.
        onAttachmentsImported()
        setMessage({ kind: 'error', text: ATTACHMENTS_NOT_SAVED })
        return
      }
      if (attachments.documentsAdded + attachments.clipsAdded + attachments.strokesAdded > 0) onAttachmentsImported()
      setMessage({ kind: 'ok', text: summary(merged.added, merged.updated, merged.kept, attachments) })
    } catch {
      setMessage({ kind: 'error', text: "Impossible d'importer cette sauvegarde : l'appareil n'a pas pu l'enregistrer." })
    }
  }

  return (
    <div className="backup">
      <div className="backup-actions">
        <button type="button" aria-label="Exporter une sauvegarde" onClick={() => void handleExport()}>
          Exporter
        </button>
        <button type="button" aria-label="Importer une sauvegarde" onClick={() => inputRef.current?.click()}>
          Importer
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          aria-label="Fichier de sauvegarde"
          className="visually-hidden"
          tabIndex={-1}
          onChange={(event) => void handleFile(event)}
        />
      </div>
      <p role="status">{message?.kind === 'ok' ? message.text : ''}</p>
      {message?.kind === 'error' && <p role="alert">{message.text}</p>}
    </div>
  )
}
