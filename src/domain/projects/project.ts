/**
 * Projet : instance d'un patron avec son propre état (ADR-0002). Définition (grille) et exécution
 * (rang, compteurs, marqueurs) restent séparées : le Patron ne change jamais, le Projet évolue.
 * Tout est immuable ; l'horloge est toujours passée en paramètre (aucune date cachée).
 */
import type { MagicMarker, Overrides } from '../charts'
import { createTracker, linkedWith, linkItems, pruneLinks, reduce, type TrackerEvent, type TrackerState } from '../counters'
import { clearMarks, createPageGrid, paintMarks, pruneMarks, toggleMark, type PageGrid } from '../pagegrid'
import { MAX_TOTAL_ROWS, totalRowsOf, type Section } from './sections'
import type { MarkerStyle } from './style'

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
  /** Couleurs choisies pour les marqueurs ; absent : celles de départ (`markerStyleOf`). */
  readonly markerStyle?: MarkerStyle
  /** Grilles du PDF : opacité (en pourcentage) des cases de chaque couleur « #rrggbb » ; couleur absente : opaque. */
  readonly markOpacity?: Readonly<Record<string, number>>
  /** `true` : le marqueur de colonne est masqué (grille de démonstration et grilles du PDF). Absent = affiché. */
  readonly columnHidden?: boolean
  /** `false` pour un patron écrit, sans grille. Absent (projets antérieurs) = avec grille : voir `showsChart`. */
  readonly hasChart?: boolean
  /** Sections d'un patron écrit ; absent ou vide = un seul bloc de rangs. */
  readonly sections?: readonly Section[]
  /** Grilles de diagrammes repérées sur les pages du PDF (patron écrit) : celle qui est suivie surligne le rang et la colonne. */
  readonly pageGrids?: readonly PageGrid[]
  /** La grille suivie ; une seule à la fois. Absent = aucune grille repérée. */
  readonly activeGridId?: string
  /** Où l'on en est dans les PDF : retrouvé à la réouverture du projet. */
  readonly reading?: Reading
  readonly createdAt: number
  readonly updatedAt: number
}

export type ProjectPatch = Partial<
  Pick<Project, 'name' | 'tracker' | 'markers' | 'overrides' | 'showRunCounts' | 'rowMode' | 'columnHidden'>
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
  totalRows?: number | undefined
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
 * Total de rangs d'un patron écrit ; refuse ce que la création ou la sauvegarde ne saurait relire.
 * Sans section, le patron n'a pas de total : le rang se compte sans fin (`undefined`).
 */
function checkedTotalRows(sections: readonly Section[]): number | undefined {
  if (sections.length === 0) return undefined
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
  const { totalRows: previousTotal, ...withoutTotal } = tracker
  void previousTotal
  return {
    ...project,
    name,
    sections: changes.sections,
    tracker:
      totalRows === undefined
        ? withoutTotal
        : { ...withoutTotal, totalRows, row: Math.min(tracker.row, totalRows) },
    updatedAt: Math.max(project.updatedAt, now),
  }
}

// ─── Grilles repérées sur le PDF (patron écrit) ────────────────────────────────────────────────

/** Ce qu'on peut changer d'une grille déjà repérée ; l'identité, la place, les liens et les cases colorées ont leurs propres opérations. */
export type GridPatch = Partial<Pick<PageGrid, 'name' | 'documentId' | 'page' | 'box' | 'columns' | 'rows' | 'columnCuts' | 'rowCuts' | 'marks'>>

/** Une grille enregistrée avant qu'elle ne garde sa place : elle partait d'un rang du projet (`startRow`). */
type StoredGrid = Omit<PageGrid, 'done'> & { readonly done?: number; readonly startRow?: number }

/** Un projet enregistré avec une seule grille (`pageGrid`, sans nom), ou avec des grilles sans place propre. */
export type LegacyProject = Omit<Project, 'pageGrids'> & {
  readonly pageGrids?: readonly StoredGrid[]
  readonly pageGrid?: Omit<PageGrid, 'id' | 'name' | 'done' | 'link' | 'marks'>
}

const gridsOf = (project: Project): readonly PageGrid[] => project.pageGrids ?? []

/** La grille suivie, s'il y en a une. */
export const activeGrid = (project: Project): PageGrid | undefined =>
  gridsOf(project).find((grid) => grid.id === project.activeGridId)

function requireWritten(project: Project): void {
  if (showsChart(project)) throw new RangeError('Seul un patron écrit prend des grilles repérées sur le PDF')
}

function findGrid(project: Project, gridId: string): PageGrid {
  const grid = gridsOf(project).find((candidate) => candidate.id === gridId)
  if (!grid) throw new RangeError(`Grille inconnue : ${gridId}`)
  return grid
}

/** Le suivi prend autant de colonnes que la grille suivie ; la colonne marquée ne sort jamais de la grille. */
const followedBy = (tracker: TrackerState, columns: number): TrackerState => ({
  ...tracker,
  totalStitches: columns,
  stitch: Math.min(tracker.stitch, columns),
})

const stamped = (project: Project, now: number): number => Math.max(project.updatedAt, now)

function replaceGrid(project: Project, next: PageGrid, now: number): Project {
  const previous = findGrid(project, next.id)
  if (JSON.stringify(previous) === JSON.stringify(next)) return project
  return {
    ...project,
    pageGrids: gridsOf(project).map((grid) => (grid.id === next.id ? next : grid)),
    tracker: project.activeGridId === next.id ? followedBy(project.tracker, next.columns) : project.tracker,
    updatedAt: stamped(project, now),
  }
}

/** Suit une grille : on la retrouve où on l'avait laissée, et ses colonnes deviennent celles du suivi. Même projet quand elle est déjà suivie. */
export function followPageGrid(project: Project, gridId: string, now: number): Project {
  requireWritten(project)
  const grid = findGrid(project, gridId)
  if (project.activeGridId === gridId) return project
  return { ...project, activeGridId: gridId, tracker: followedBy(project.tracker, grid.columns), updatedAt: stamped(project, now) }
}

/** La grille suivie et celles qui se tricotent sur les mêmes rangs. */
export const shownGridIds = (project: Project): readonly string[] =>
  project.activeGridId === undefined ? [] : linkedWith(gridsOf(project), project.activeGridId).map((grid) => grid.id)

/** Lie deux grilles qui se tricotent sur les mêmes rangs, ou sort la seconde du groupe. Chacune garde sa place. */
export function linkPageGrids(project: Project, gridId: string, otherId: string, linked: boolean, now: number): Project {
  requireWritten(project)
  findGrid(project, gridId)
  findGrid(project, otherId)
  const grids = linkItems(gridsOf(project), gridId, otherId, linked)
  return grids === gridsOf(project) ? project : { ...project, pageGrids: grids, updatedAt: stamped(project, now) }
}

/** Corrige la place d'une grille (rangs tricotés dessus) sans toucher au rang du projet. */
export function setPageGridDone(project: Project, gridId: string, done: number, now: number): Project {
  requireWritten(project)
  const grid = findGrid(project, gridId)
  return replaceGrid(project, createPageGrid({ ...grid, done: Math.max(0, done) }), now)
}

/**
 * Applique un événement du suivi. Un rang suivant ou précédent fait aussi avancer ou reculer la place de la grille suivie et de
 * ses grilles liées : le rang du projet, lui, ne compte qu'une fois.
 */
export function trackProject(project: Project, event: TrackerEvent, now: number): Project {
  const onRows =
    event.type === 'NEXT_ROW'
      ? { type: event.type, grids: shownGridIds(project) }
      : event.type === 'PREV_ROW'
        ? { type: event.type, grids: shownGridIds(project), stuck: gridsOf(project).filter((grid) => grid.done === 0).map((grid) => grid.id) }
        : event
  const { state, grids = [] } = reduce(project.tracker, onRows)
  if (state === project.tracker) return project
  const moved: Project = { ...project, tracker: state, updatedAt: stamped(project, now) }
  if (grids.length === 0 || !project.pageGrids) return moved
  const step = event.type === 'NEXT_ROW' ? 1 : -1
  return {
    ...moved,
    pageGrids: project.pageGrids.map((grid) => (grids.includes(grid.id) ? { ...grid, done: Math.max(0, grid.done + step) } : grid)),
  }
}

/** Rattache une grille repérée sur le PDF ; la première est aussitôt suivie, les suivantes attendent qu'on les suive. */
export function addPageGrid(project: Project, grid: PageGrid, now: number): Project {
  requireWritten(project)
  if (gridsOf(project).some((candidate) => candidate.id === grid.id)) {
    throw new RangeError(`Une grille porte déjà l’identifiant ${grid.id}`)
  }
  const added: Project = { ...project, pageGrids: [...gridsOf(project), grid], updatedAt: stamped(project, now) }
  return project.activeGridId === undefined ? followPageGrid(added, grid.id, now) : added
}

/** Change le nom, la page ou la forme d'une grille ; les cases colorées qui sortent d'une grille réduite sont oubliées. */
export function updatePageGrid(project: Project, gridId: string, patch: GridPatch, now: number): Project {
  requireWritten(project)
  const grid = findGrid(project, gridId)
  const { columnCuts: oldColumnCuts, rowCuts: oldRowCuts, ...bare } = grid
  // Refaire la forme (cadre, colonnes, rangs) dit aussi quelles lignes sont déplacées : sans elles, la grille redevient régulière.
  const reshaped = 'box' in patch || 'columns' in patch || 'rows' in patch
  const merged = { ...bare, ...(reshaped ? {} : { columnCuts: oldColumnCuts, rowCuts: oldRowCuts }), ...patch }
  return replaceGrid(project, createPageGrid({ ...merged, marks: pruneMarks(patch.marks ?? grid.marks, merged.columns, merged.rows) }), now)
}

/** Les compteurs d'une grille retirée reviennent à tout le projet, avec leur valeur. */
const released = (tracker: TrackerState, gridId: string): TrackerState =>
  tracker.counters.reduce(
    (state, counter) =>
      counter.kind !== 'manual' && counter.gridId === gridId ? reduce(state, { type: 'SET_COUNTER_GRID', id: counter.id, gridId: null }).state : state,
    tracker,
  )

/** Retire une grille. Si c'était la suivie, la première restante prend le relais ; sans grille, une seule colonne comme avant. */
export function removeDocumentGrids(project: Project, documentId: string, now: number): Project {
  return (project.pageGrids ?? [])
    .filter((grid) => grid.documentId === documentId)
    .reduce((current, grid) => removePageGrid(current, grid.id, now), project)
}

export function removePageGrid(project: Project, gridId: string, now: number): Project {
  requireWritten(project)
  findGrid(project, gridId)
  const remaining = pruneLinks(gridsOf(project).filter((grid) => grid.id !== gridId))
  const { pageGrids: previousGrids, activeGridId: previousActive, ...rest } = project
  void previousGrids
  void previousActive
  const tracker = released(project.tracker, gridId)
  // Celle qui se tricotait avec la grille retirée prend le relais avant toute autre.
  const partner = linkedWith(gridsOf(project), gridId).find((grid) => grid.id !== gridId)
  const first = remaining.find((grid) => grid.id === partner?.id) ?? remaining[0]
  if (!first) {
    return { ...rest, tracker: followedBy(tracker, 1), updatedAt: stamped(project, now) }
  }
  const kept: Project = { ...rest, pageGrids: remaining, tracker, updatedAt: stamped(project, now) }
  if (project.activeGridId !== gridId) return { ...kept, activeGridId: project.activeGridId as string }
  return followPageGrid(kept, first.id, now)
}

/** Colore une case d'une grille ; la retoucher avec la même couleur l'enlève. Refuse une case hors grille ou une couleur hors palette. */
export function toggleGridMark(
  project: Project,
  gridId: string,
  row: number,
  column: number,
  color: string,
  now: number,
): Project {
  requireWritten(project)
  const grid = findGrid(project, gridId)
  return replaceGrid(project, createPageGrid({ ...grid, marks: toggleMark(grid.marks, row, column, color) }), now)
}

/** Colore d'un coup les cases données d'une grille (une proposition validée). Refuse une case hors grille ou une couleur hors palette. */
export function paintGridMarks(project: Project, gridId: string, cells: readonly string[], color: string, now: number): Project {
  requireWritten(project)
  const grid = findGrid(project, gridId)
  return replaceGrid(project, createPageGrid({ ...grid, marks: paintMarks(grid.marks, cells, color) }), now)
}

/** Efface toutes les cases colorées d'une grille, ou seulement celles d'une couleur. */
export function clearGridMarks(project: Project, gridId: string, color: string | undefined, now: number): Project {
  requireWritten(project)
  const grid = findGrid(project, gridId)
  return replaceGrid(project, createPageGrid({ ...grid, marks: clearMarks(grid.marks, color) }), now)
}

/**
 * Met à jour un projet enregistré : l'ancienne grille unique va dans la liste, suivie, avec un nom ; une grille sans place propre
 * en reçoit une. La grille suivie garde son rang affiché (rangs depuis son départ), les autres repartaient de toute façon de 0.
 * Sans effet sur un projet à jour.
 */
export function migrateProject(project: LegacyProject): Project {
  const { pageGrid, ...rest } = project
  const rowsSince = (startRow: number): number => Math.max(0, project.tracker.row - startRow)
  if (pageGrid) {
    const id = `${project.id}-grille-1`
    const grid = createPageGrid({ id, name: 'Grille 1', ...pageGrid, done: rowsSince(1) })
    return { ...rest, pageGrids: [grid], activeGridId: id }
  }
  if (!project.pageGrids?.some((grid) => grid.done === undefined)) return project as Project
  const pageGrids = project.pageGrids.map(({ startRow = 1, done, ...grid }) => {
    const since = project.tracker.row - startRow
    // Revenu avant le rang de départ, l'ancien affichage repartait de la fin de la grille : on garde ce qu'il montrait.
    const followed = since >= 0 ? since : ((since % grid.rows) + grid.rows) % grid.rows
    return { ...grid, done: done ?? (grid.id === project.activeGridId ? followed : 0) }
  })
  return { ...rest, pageGrids }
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
