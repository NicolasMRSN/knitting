import { useRef, useState, type ChangeEvent } from 'react'
import { BACKUP_TOO_LARGE, MAX_BACKUP_CHARS, parseBackup, serializeBackup } from '../../data/backup'
import { mergeProjects, type Project, type ProjectRepository } from '../../domain/projects'

interface BackupControlsProps {
  readonly repository: ProjectRepository
  /** Projet affiché : exporté même si son écriture est encore en file. */
  readonly project: Project
  /** Appelé avec le projet à afficher après une importation qui a changé quelque chose. */
  readonly onImported: (project: Project) => void
}

type Message = { readonly kind: 'ok' | 'error'; readonly text: string }

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`

function summary(added: number, updated: number, kept: number): string {
  const parts = [
    added > 0 && plural(added, 'projet ajouté', 'projets ajoutés'),
    updated > 0 && `${updated} mis à jour`,
    kept > 0 && plural(kept, 'conservé', 'conservés'),
  ].filter(Boolean)
  return `Sauvegarde importée : ${parts.join(', ') || 'aucun projet dans ce fichier'}.`
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/**
 * Export / import JSON, toujours disponible (CLAUDE.md règle 4, ADR-0005) : sur iPhone, le fichier
 * peut être rangé dans iCloud Drive depuis la feuille de partage, sans API iCloud.
 */
export function BackupControls({ repository, project, onImported }: BackupControlsProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<Message | null>(null)

  const handleExport = async () => {
    try {
      const { projects } = mergeProjects(await repository.list(), [project])
      const now = Date.now()
      const day = new Date(now).toISOString().slice(0, 10)
      download(new Blob([serializeBackup(projects, now)], { type: 'application/json' }), `knitting-sauvegarde-${day}.json`)
      setMessage({ kind: 'ok', text: `Sauvegarde exportée (${plural(projects.length, 'projet', 'projets')}).` })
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
      const merged = mergeProjects(await repository.list(), parsed.projects)
      await repository.saveMany(merged.projects)
      setMessage({ kind: 'ok', text: summary(merged.added, merged.updated, merged.kept) })
      if (merged.added + merged.updated > 0) {
        const latest = merged.projects.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a))
        onImported(latest)
      }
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
