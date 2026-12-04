/**
 * Projet : instance d'un patron avec son propre état (ADR-0002). Définition (grille) et exécution
 * (rang, compteurs, marqueurs) restent séparées : le Patron ne change jamais, le Projet évolue.
 * Tout est immuable ; l'horloge est toujours passée en paramètre (aucune date cachée).
 */
import type { MagicMarker, Overrides } from '../charts'
import { createTracker, type TrackerState } from '../counters'
import type { PageGrid } from '../pagegrid'
import { MAX_TOTAL_ROWS, totalRowsOf, type Section } from './sections'

export type RowMarkerMode = 'band' | 'inverted' | 'off'

/** Le PDF regardé, sa page et, le cas échéant, la capture de zone affichée à la place de la page. */
export interface Reading {
  readonly documentId: string
  readonly page: number
  readonly clipId?: string
}

export interface Project {
  readonly id: string
  readonly name: string
  readonly tracker: TrackerState
  readonly markers: readonly MagicMarker[]
  readonly overrides: Overrides
  readonly showRunCounts: boolean
  readonly rowMode: RowMarkerMode
  /** `false` pour un patron écrit, sans grille. Absent (projets antérieurs) = avec grille : voir `showsChart`. */
  readonly hasChart?: boolean
  /** Sections d'un patron écrit ; absent ou vide = un seul bloc de rangs. */
  readonly sections?: readonly Section[]
  /** Grille d'un diagramme repérée sur une page du PDF (patron écrit) : le suivi y surligne le rang et la colonne. */
  readonly pageGrid?: PageGrid
  /** Où l'on en est dans les PDF : retrouvé à la réouverture du projet. */
  readonly reading?: Reading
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

/** Total de rangs d'un patron écrit ; refuse ce que la création ou la sauvegarde ne saurait relire. */
function checkedTotalRows(sections: readonly Section[]): number {
  if (sections.length === 0) throw new RangeError('Un patron écrit a besoin d’au moins une section')
  if (new Set(sections.map((section) => section.id)).size !== sections.length) {
    throw new RangeError('Deux sections ont le même identifiant')
  }
  const totalRows = totalRowsOf(sections)
  if (totalRows > MAX_TOTAL_ROWS) throw new RangeError(`Un patron ne dépasse pas ${MAX_TOTAL_ROWS} rangs au total`)
  return totalRows
}

/**
 * Patron écrit (sans grille) : un seul rang suivi sur la somme des rangs des sections. Un patron
 * en texte n'a pas de colonnes : `totalStitches` vaut 1 pour rester dans les règles du moteur.
 */
export function createWrittenProject(params: {
  id: string
  name: string
  sections: readonly Section[]
  now: number
}): Project {
  const totalRows = checkedTotalRows(params.sections)
  return {
    ...createProject({
      id: params.id,
      name: params.name,
      totalRows,
      totalStitches: 1,
      now: params.now,
    }),
    hasChart: false,
    sections: params.sections,
  }
}

const SEPARATOR = String.fromCharCode(0)
const sectionsKey = (sections: readonly Section[]): string =>
  sections.map((section) => [section.id, section.name, section.rows].join(SEPARATOR)).join(SEPARATOR + SEPARATOR)

/**
 * Modifie le nom et les sections d'un patron écrit. Le rang suivi est un numéro sur tout le patron : il ne
 * bouge pas quand on change les sections (sauf s'il dépasse le nouveau total, alors le dernier rang). Les
 * compteurs sont conservés. Même projet en retour quand rien ne change ; la date ne recule jamais.
 */
export function editWrittenProject(
  project: Project,
  changes: { readonly name: string; readonly sections: readonly Section[] },
  now: number,
): Project {
  if (showsChart(project)) throw new RangeError('Seul un patron écrit a des sections')
  const totalRows = checkedTotalRows(changes.sections)
  const name = changes.name.trim() || project.name
  const { tracker } = project
  if (name === project.name && totalRows === tracker.totalRows && sectionsKey(changes.sections) === sectionsKey(project.sections ?? [])) {
    return project
  }
  return {
    ...project,
    name,
    sections: changes.sections,
    tracker: { ...tracker, totalRows, row: Math.min(tracker.row, totalRows) },
    updatedAt: Math.max(project.updatedAt, now),
  }
}

/**
 * Rattache (ou retire, avec `null`) la grille repérée sur le PDF d'un patron écrit. Le suivi prend alors
 * autant de colonnes que la grille ; le rang, les compteurs et les sections ne changent pas.
 */
export function setPageGrid(project: Project, grid: PageGrid | null, now: number): Project {
  if (showsChart(project)) throw new RangeError('Seul un patron écrit prend une grille repérée sur le PDF')
  if (JSON.stringify(project.pageGrid ?? null) === JSON.stringify(grid)) return project
  const { pageGrid: removed, ...rest } = project
  void removed
  const totalStitches = grid?.columns ?? 1
  return {
    ...rest,
    ...(grid ? { pageGrid: grid } : {}),
    tracker: { ...project.tracker, totalStitches, stitch: Math.min(project.tracker.stitch, totalStitches) },
    updatedAt: Math.max(project.updatedAt, now),
  }
}

/**
 * Retient (ou oublie, avec `null`) le PDF, la page et la capture regardés. Rien n'est vérifié contre les
 * PDF du projet : une lecture dont le PDF a disparu est simplement ignorée à la réouverture.
 */
export function setReading(project: Project, reading: Reading | null, now: number): Project {
  if (reading && (reading.documentId === '' || !Number.isInteger(reading.page) || reading.page < 1 || reading.clipId === '')) {
    throw new RangeError('Une lecture a besoin d’un PDF, d’une page entière à partir de 1 et d’une capture non vide')
  }
  if (JSON.stringify(project.reading ?? null) === JSON.stringify(reading)) return project
  const { reading: removed, ...rest } = project
  void removed
  return {
    ...rest,
    ...(reading ? { reading } : {}),
    updatedAt: Math.max(project.updatedAt, now),
  }
}

/** Les projets créés avant les patrons écrits n'ont pas le champ : ils ont une grille. */
export const showsChart = (project: Project): boolean => project.hasChart !== false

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

/** Ouvrir un projet en fait le plus récent : c'est celui que l'on retrouve au prochain démarrage. */
export function touchProject(project: Project, now: number): Project {
  return now > project.updatedAt ? { ...project, updatedAt: now } : project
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
