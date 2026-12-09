import { useEffect, useRef, useState } from 'react'
import type { DocumentRepository } from '../../domain/documents'
import { locateSection, showsChart, type Project, type ProjectRepository } from '../../domain/projects'
import { useOnline } from '../../ui/useOnline'

const LIST_FAILED = 'Impossible de lire les projets : le stockage de l’appareil est peut-être indisponible.'
const REMOVE_FAILED = 'La suppression de ce projet n’a pas abouti : une partie de ses PDF a peut-être déjà été effacée. Réessayez.'

interface ProjectsScreenProps {
  readonly repository: ProjectRepository
  readonly documentRepository: DocumentRepository
  /** Projet affiché dans le suivi : on ne le supprime pas sous les doigts. */
  readonly currentId: string | undefined
  readonly onOpen: (id: string) => void
  readonly onNew: () => void
  readonly onClose: () => void
  /** Absent : Ravelry n'est pas configuré, on ne le propose pas. */
  readonly onRavelry?: (() => void) | undefined
  /** Absent : Dropbox n'est pas configuré, on ne le propose pas. */
  readonly onDropbox?: (() => void) | undefined
}

/** Où l'on en est : « Corps · rang 12 sur 100 » pour un patron écrit, « Rang 7 sur 48 » sinon, « Rang 14 » sans total. */
function describeProgress(project: Project): string {
  const { row, totalRows } = project.tracker
  const position = locateSection(project.sections ?? [], row)
  return position && !showsChart(project)
    ? `${position.section.name} · rang ${position.rowInSection} sur ${position.section.rows}`
    : totalRows === undefined
      ? `Rang ${row}`
      : `Rang ${row} sur ${totalRows}`
}

/** Les projets de l'appareil : en ouvrir un, en commencer un, en supprimer un (deux appuis). */
export function ProjectsScreen({ repository, documentRepository, currentId, onOpen, onNew, onClose, onRavelry, onDropbox }: ProjectsScreenProps) {
  const online = useOnline()
  const [projects, setProjects] = useState<readonly Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [armedId, setArmedId] = useState<string | null>(null)
  // Projet en cours de suppression : on ne l'ouvre pas, et on ne lance pas une autre suppression par-dessus.
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const headingRef = useRef<HTMLHeadingElement>(null)
  // Le bouton qui a ouvert cet écran a disparu : le focus passe au titre, qui est annoncé.
  useEffect(() => headingRef.current?.focus(), [])

  useEffect(() => {
    let cancelled = false
    repository.list().then(
      (list) => {
        if (!cancelled) setProjects(list)
      },
      () => {
        if (!cancelled) {
          setProjects([])
          setError(LIST_FAILED)
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [repository])

  const remove = async (project: Project) => {
    setArmedId(null)
    setRemovingId(project.id)
    try {
      // Les PDF d'abord : un projet sans PDF se rouvre, des PDF sans projet resteraient perdus dans le stockage.
      for (const document of await documentRepository.listByProject(project.id)) await documentRepository.remove(document.id)
      await repository.remove(project.id)
    } catch {
      setError(REMOVE_FAILED)
      // L'état réel du stockage, pas celui d'avant : une partie a pu être effacée.
      await repository.list().then(setProjects, () => undefined)
      return setRemovingId(null)
    }
    setError(null)
    setRemovingId(null)
    setProjects((previous) => previous?.filter((other) => other.id !== project.id) ?? null)
    setAnnouncement(`Projet ${project.name} supprimé`)
    headingRef.current?.focus()
  }

  return (
    <section className="projects" aria-label="Projets">
      <header className="screen-head">
        <h1 ref={headingRef} tabIndex={-1}>
          Mes projets
        </h1>
        <button type="button" className="mode-button" aria-label="Fermer" onClick={onClose}>
          ✕
        </button>
      </header>
      <button type="button" className="primary-button" aria-label="Nouveau projet" onClick={onNew}>
        <span aria-hidden="true">＋ Nouveau projet</span>
      </button>
      {onRavelry && (
        <button type="button" className="secondary-button" aria-label="Trouver un patron sur Ravelry" disabled={!online} onClick={onRavelry}>
          <span aria-hidden="true">🔎 Trouver un patron sur Ravelry</span>
        </button>
      )}
      {onDropbox && (
        <button type="button" className="secondary-button" aria-label="Sauvegarde Dropbox" disabled={!online} onClick={onDropbox}>
          <span aria-hidden="true">☁ Sauvegarde Dropbox</span>
        </button>
      )}
      {(onRavelry || onDropbox) && !online && <small>Nécessite une connexion</small>}
      {error && (
        <p role="alert" className="save-error">
          {error}
        </p>
      )}
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
      {projects === null && <p role="status">Chargement des projets…</p>}
      {projects?.length === 0 && !error && <p>Aucun projet pour l’instant.</p>}
      <ul className="project-list">
        {projects?.map((project) => {
          const current = project.id === currentId
          const armed = project.id === armedId
          const { row, totalRows } = project.tracker
          return (
            <li key={project.id} className={`project-card${current ? ' current' : ''}`}>
              <div className="project-top">
                <h2>{project.name}</h2>
                <span className="tag">{showsChart(project) ? 'Grille' : 'Patron écrit'}</span>
              </div>
              {current && <span className="tag current-tag">Ouvert</span>}
              <small>{describeProgress(project)}</small>
              {totalRows !== undefined && (
                <div className="project-bar" aria-hidden="true">
                  <i style={{ width: `${Math.round((row / totalRows) * 100)}%` }} />
                </div>
              )}
              {!current && (
                <div className="project-actions">
                  <button
                    type="button"
                    aria-label={`Ouvrir ${project.name}`}
                    disabled={removingId !== null}
                    onClick={() => onOpen(project.id)}
                  >
                    Ouvrir
                  </button>
                  {/* Même bouton armé ou non : le focus ne se perd pas entre les deux appuis. */}
                  <button
                    type="button"
                    className="danger"
                    aria-label={armed ? `Sûr ? Supprimer ${project.name}` : `Supprimer ${project.name}`}
                    disabled={removingId !== null}
                    onClick={() => (armed ? void remove(project) : setArmedId(project.id))}
                  >
                    {armed ? 'Sûr ?' : 'Supprimer…'}
                  </button>
                  {armed && (
                    <button type="button" onClick={() => setArmedId(null)}>
                      Annuler
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className="screen-note">
        Supprimer demande deux appuis. Le PDF du projet, ses captures et ses gribouillis sont supprimés avec lui : pensez à exporter une
        sauvegarde avant.
      </p>
    </section>
  )
}
