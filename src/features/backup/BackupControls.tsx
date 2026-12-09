import { useRef, useState, type ChangeEvent } from 'react'
import { BACKUP_TOO_LARGE, MAX_BACKUP_CHARS } from '../../data/backup'
import type { DocumentRepository } from '../../domain/documents'
import type { Project, ProjectRepository } from '../../domain/projects'
import { createBackupFile, restoreBackup, type Message } from './backupService'
import { recordBackup } from './lastBackup'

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
  /** Un PDF choisi à la place d'une sauvegarde : il rejoint le patron, comme avec « ＋ PDF » des notes. */
  readonly onAddPdf: (file: File) => void
}

const REVOKE_DELAY_MS = 10_000

const isPdf = (file: File): boolean => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')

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
 * Export JSON et import (une sauvegarde JSON, ou un PDF de plus pour le patron), toujours disponibles (CLAUDE.md
 * règle 4, ADR-0005) : sur iPhone, le fichier peut être rangé dans iCloud Drive depuis la feuille de partage, sans API iCloud.
 */
export function BackupControls({
  repository,
  documentRepository,
  project,
  onImported,
  onAttachmentsImported,
  onAddPdf,
}: BackupControlsProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<Message | null>(null)

  const handleExport = async () => {
    const now = Date.now()
    const file = await createBackupFile({ repository, documentRepository, live: project }, now)
    if (!file.ok) {
      setMessage({ kind: 'error', text: file.error })
      return
    }
    download(new Blob([file.json], { type: 'application/json' }), file.filename)
    recordBackup(now)
    setMessage({ kind: 'ok', text: file.message })
  }

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = '' // permet de rechoisir le même fichier
    if (!file) return
    if (isPdf(file)) return onAddPdf(file)
    if (file.size > MAX_BACKUP_CHARS) {
      setMessage({ kind: 'error', text: BACKUP_TOO_LARGE })
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch {
      setMessage({ kind: 'error', text: "Impossible de lire ce fichier : l'appareil n'a pas pu l'ouvrir." })
      return
    }
    const result = await restoreBackup(text, { repository, documentRepository, live: project })
    if (result.imported) onImported(result.imported)
    if (result.attachmentsChanged) onAttachmentsImported()
    setMessage(result.message)
  }

  return (
    <div className="backup">
      <div className="backup-actions">
        <button type="button" aria-label="Exporter une sauvegarde" onClick={() => void handleExport()}>
          Exporter
        </button>
        <button type="button" aria-label="Importer un PDF ou une sauvegarde" onClick={() => inputRef.current?.click()}>
          Importer…
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json,.pdf,application/pdf"
          aria-label="Fichier à importer"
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
