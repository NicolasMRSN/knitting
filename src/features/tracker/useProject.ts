import { useCallback, useEffect, useRef, useState } from 'react'
import { reduce, type TrackerEvent } from '../../domain/counters'
import { touchProject, updateProject, type Project, type ProjectPatch, type ProjectRepository } from '../../domain/projects'

const STORAGE_UNAVAILABLE =
  "Le stockage de l'appareil est indisponible : le suivi ne sera pas conservé. Exportez une sauvegarde dès que possible."
const SAVE_FAILED =
  "Le dernier changement n'est pas enregistré : stockage de l'appareil indisponible ou plein."

export interface ProjectApi {
  /** `null` pendant le chargement. */
  readonly project: Project | null
  /** Message à afficher quand l'état n'a pas pu être enregistré ; `null` sinon. */
  readonly saveError: string | null
  readonly dispatch: (event: TrackerEvent) => void
  readonly patch: (patch: ProjectPatch) => void
  /** Applique une modification calculée sur le projet courant (`now` : l'heure du changement). Même projet en retour : rien à écrire. */
  readonly change: (update: (project: Project, now: number) => Project) => void
  /** Remplace le projet affiché (après une importation). */
  readonly replace: (project: Project) => void
}

/**
 * Charge le projet demandé, sinon le plus récent (ou en crée un) ; l'ouvrir en fait le plus récent,
 * donc celui que l'on retrouve au prochain démarrage. Ensuite puis écrit dans le dépôt à chaque changement :
 * jamais d'état utilisateur perdu (CLAUDE.md règle 4). Les écritures sont mises en file pour
 * arriver dans l'ordre. `bootstrap` doit être stable (fonction de module).
 */
export function useProject(
  repository: ProjectRepository,
  bootstrap: () => Project,
  now: () => number = Date.now,
  projectId?: string,
): ProjectApi {
  const [project, setProject] = useState<Project | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const savedRef = useRef<Project | null>(null)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  // Faux quand la lecture du stockage a échoué : le projet affiché est un projet de secours, et
  // l'écrire (plus récent que le vrai) le ferait choisir au prochain démarrage à la place du vrai.
  const persistRef = useRef(true)
  const nowRef = useRef(now)
  useEffect(() => {
    nowRef.current = now
  }, [now])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      let loaded: Project
      let touched: Project | undefined
      try {
        const wanted = projectId === undefined ? undefined : await repository.get(projectId)
        const [latest] = wanted ? [] : await repository.list()
        loaded = wanted ? touchProject(wanted, nowRef.current()) : (latest ?? bootstrap())
        if (wanted && loaded !== wanted) touched = loaded
        if (!wanted && !latest) await repository.save(loaded)
      } catch {
        loaded = bootstrap()
        persistRef.current = false
        if (!cancelled) setSaveError(STORAGE_UNAVAILABLE)
      }
      savedRef.current = loaded
      // « Dernier utilisé » est un confort, écrit à part : s'il échoue, le vrai projet reste affiché (jamais la démo à sa place).
      if (touched) void repository.save(touched).catch(() => undefined)
      if (!cancelled) setProject(loaded)
    })()
    return () => {
      cancelled = true
    }
  }, [repository, bootstrap, projectId])

  useEffect(() => {
    if (!project || project === savedRef.current) return
    savedRef.current = project
    if (!persistRef.current) return
    queueRef.current = queueRef.current
      .then(() => repository.save(project))
      .then(
        () => setSaveError(null),
        () => setSaveError(SAVE_FAILED),
      )
  }, [project, repository])

  const dispatch = useCallback(
    (event: TrackerEvent) => {
      const at = now()
      // Les rappels déclenchés (`triggered`) seront affichés par l'UI des compteurs.
      setProject((current) => current && updateProject(current, { tracker: reduce(current.tracker, event).state }, at))
    },
    [now],
  )

  const patch = useCallback(
    (changes: ProjectPatch) => {
      const at = now()
      setProject((current) => current && updateProject(current, changes, at))
    },
    [now],
  )

  const change = useCallback(
    (update: (current: Project, at: number) => Project) => {
      const at = now()
      setProject((current) => current && update(current, at))
    },
    [now],
  )

  const replace = useCallback((next: Project) => setProject(next), [])

  return { project, saveError, dispatch, patch, change, replace }
}
