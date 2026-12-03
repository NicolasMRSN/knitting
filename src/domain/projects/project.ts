/**
 * Projet : instance d'un patron avec son propre état (ADR-0002). Définition (grille) et exécution
 * (rang, compteurs, marqueurs) restent séparées : le Patron ne change jamais, le Projet évolue.
 * Tout est immuable ; l'horloge est toujours passée en paramètre (aucune date cachée).
 */
import type { MagicMarker, Overrides } from '../charts'
import { createTracker, type TrackerState } from '../counters'

export type RowMarkerMode = 'band' | 'inverted' | 'off'

export interface Project {
  readonly id: string
  readonly name: string
  readonly tracker: TrackerState
  readonly markers: readonly MagicMarker[]
  readonly overrides: Overrides
  readonly showRunCounts: boolean
  readonly rowMode: RowMarkerMode
  readonly createdAt: number
  readonly updatedAt: number
}

export type ProjectPatch = Partial<
  Pick<Project, 'name' | 'tracker' | 'markers' | 'overrides' | 'showRunCounts' | 'rowMode'>
>

export interface MergeResult {
  readonly projects: readonly Project[]
  /** Projets du fichier absents de l'appareil. */
  readonly added: number
  /** Projets locaux remplacés par une version plus récente du fichier. */
  readonly updated: number
  /** Projets locaux conservés (plus récents ou identiques). */
  readonly kept: number
  /** Les seuls à écrire : ajoutés ou mis à jour. Réécrire les autres risquerait d'écraser un tap plus récent. */
  readonly changed: readonly Project[]
}

const DEFAULT_NAME = 'Mon projet'

export function createProject(params: {
  id: string
  name: string
  totalRows: number
  totalStitches: number
  now: number
}): Project {
  if (params.id === '') throw new RangeError('Un projet a besoin d’un identifiant')
  return {
    id: params.id,
    name: params.name.trim() || DEFAULT_NAME,
    tracker: createTracker({ totalRows: params.totalRows, totalStitches: params.totalStitches }),
    markers: [],
    overrides: {},
    showRunCounts: true,
    rowMode: 'band',
    createdAt: params.now,
    updatedAt: params.now,
  }
}

/**
 * Applique un changement. Renvoie le même projet quand rien ne change : l'appelant n'a alors
 * rien à écrire. La date de modification ne recule jamais.
 */
export function updateProject(project: Project, patch: ProjectPatch, now: number): Project {
  const cleaned: ProjectPatch =
    patch.name === undefined ? patch : { ...patch, name: patch.name.trim() || project.name }
  const changed = (Object.keys(cleaned) as (keyof ProjectPatch)[]).some(
    (key) => cleaned[key] !== project[key],
  )
  if (!changed) return project
  return { ...project, ...cleaned, updatedAt: Math.max(project.updatedAt, now) }
}

/** Fusion d'un fichier de sauvegarde : par projet, le dernier `updatedAt` gagne (ADR-0005). */
export function mergeProjects(local: readonly Project[], incoming: readonly Project[]): MergeResult {
  const byId = new Map(local.map((project) => [project.id, project]))
  let added = 0
  let updated = 0
  let kept = 0
  const changed: Project[] = []
  for (const candidate of incoming) {
    const existing = byId.get(candidate.id)
    if (!existing) {
      byId.set(candidate.id, candidate)
      changed.push(candidate)
      added++
    } else if (candidate.updatedAt > existing.updatedAt) {
      byId.set(candidate.id, candidate)
      changed.push(candidate)
      updated++
    } else {
      kept++
    }
  }
  return { projects: [...byId.values()], added, updated, kept, changed }
}

/** Interface déclarée dans le domaine ; `data/` l'implémente (Dexie, mémoire). */
export interface ProjectRepository {
  list(): Promise<readonly Project[]>
  get(id: string): Promise<Project | undefined>
  save(project: Project): Promise<void>
  saveMany(projects: readonly Project[]): Promise<void>
  remove(id: string): Promise<void>
}
