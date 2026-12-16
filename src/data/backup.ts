import { z } from 'zod'
import {
  INK_COLORS,
  MAX_STROKE_POINTS,
  createClip,
  createStroke,
  type Clip,
  type PatternDocument,
  type Stroke,
} from '../domain/documents'
import { MARKER_OPACITY } from '../domain/charts'
import { createPageGrid } from '../domain/pagegrid'
import { migrateProject, totalRowsOf, type Project } from '../domain/projects'
import { fromBase64, toBase64 } from './base64'

/**
 * Sauvegarde JSON (ADR-0005) : le seul moyen de survivre à une purge du stockage du navigateur et
 * de passer d'un appareil à l'autre sans compte. Le fichier vient de l'extérieur : on le valide
 * entièrement avant de toucher à la base (jamais de confiance aveugle).
 */
export const BACKUP_FORMAT = 'knitting-backup'
/** v1 : projets seuls ; v2 : + PDF (en base64) et captures de zone ; v3 : + gribouillis ; v4 : plusieurs grilles par projet (avec cases colorées) et rang sans total ; v5 : place propre et liens des grilles, compteurs liés, curseur libre et couleurs des marqueurs. Les anciens fichiers restent importables. */
export const BACKUP_VERSION = 5
/**
 * Garde-fou : l'état seul pèse quelques dizaines de Ko, mais les PDF y sont en base64 (+33 %) et
 * se comptent en Mo. Au-delà, le fichier n'est certainement pas une sauvegarde (ou le téléphone
 * ne tiendrait pas le texte en mémoire).
 */
export const MAX_BACKUP_CHARS = 150_000_000
/** Marge pour tout ce qui n'est pas PDF dans le fichier (projets, captures, mise en forme JSON). */
const JSON_OVERHEAD_CHARS = 1_000_000
export const BACKUP_TOO_LARGE = 'Ce fichier est trop volumineux pour être une sauvegarde.'

const positiveInt = z.int().min(1)
/** Sans total de rangs, le rang n'a pas de fin : on le borne tout de même (un fichier retouché ne doit rien figer). */
const MAX_OPEN_ROW = 1_000_000
/** Bornes larges mais finies : un fichier abîmé ou retouché ne doit pas figer l'écran (grille ou bandeau de pages). */
const MAX_DIMENSION = 10_000
const dimension = z.int().min(1).max(MAX_DIMENSION)
const MAX_PAGES = 10_000
/** Un fichier retouché pourrait en porter des centaines de milliers : la page les filtre à chaque rendu. */
const MAX_STROKES = 50_000
/**
 * Très au-delà de ce qu'un tricot demande, mais fini : les compteurs liés sont comparés deux à deux à chaque rang, et le journal
 * est réécrit à chaque tap. Le moteur garde `MAX_TRAIL_ROWS` rangs et `MAX_TAPS` gestes, toujours en dessous.
 */
const MAX_COUNTERS = 500
const MAX_GRIDS = 200
const MAX_JOURNAL_ROWS = 20_000
const MAX_TAPS_READ = 100
/** Une couleur est affichée telle quelle en CSS : seule une valeur hexadécimale est acceptée (pas de `url(…)`, qui ferait une requête réseau). */
const hexColor = z.string().regex(/^#[0-9a-fA-F]{3,8}$/)
const id = z.string().min(1)
// `startRow` peut valoir 0 (compteur créé avant le premier rang) ou moins (décalé par un compteur lié ou une autre grille).
const counterBase = { id, name: z.string(), startRow: z.int(), link: id.exactOptional() }
const gridBound = { gridId: id.exactOptional() }

const counterSchema = z.discriminatedUnion('kind', [
  z.object({ ...counterBase, kind: z.literal('manual'), value: z.int().min(0) }),
  z.object({ ...counterBase, ...gridBound, kind: z.literal('follow'), every: positiveInt.exactOptional() }),
  z.object({ ...counterBase, ...gridBound, kind: z.literal('rule'), every: positiveInt, times: positiveInt }),
])

/** Ce que chaque rang a fait avancer (grilles et compteurs liés), pour pouvoir le défaire puis le refaire. */
const ids = z.array(z.string()).max(MAX_COUNTERS)
const rowShape = { grids: ids, pushed: ids, held: ids }
const journal = <T extends z.ZodType>(row: T) =>
  z.record(z.string(), row).refine((rows) => Object.keys(rows).length <= MAX_JOURNAL_ROWS, { message: 'le journal des rangs est trop long' })
const trailSchema = journal(z.object(rowShape))
const redoSchema = journal(z.object({ ...rowShape, shown: ids }))
const tapsSchema = z.array(z.object({ step: z.union([z.literal(1), z.literal(-1)]), moved: ids })).max(MAX_TAPS_READ)

const hasUniqueIds = (items: readonly { readonly id: string }[]): boolean =>
  new Set(items.map((item) => item.id)).size === items.length

const trackerSchema = z
  .object({
    row: positiveInt.max(MAX_OPEN_ROW),
    stitch: positiveInt,
    // Absent : patron écrit sans nombre de rangs, qu'on compte sans fin.
    totalRows: dimension.exactOptional(),
    totalStitches: dimension,
    counters: z.array(counterSchema).max(MAX_COUNTERS),
    stitchOffset: z.number().min(0).max(1).exactOptional(),
    trail: trailSchema.exactOptional(),
    redo: redoSchema.exactOptional(),
    taps: tapsSchema.exactOptional(),
  })
  .refine((tracker) => hasUniqueIds(tracker.counters), { message: 'deux compteurs ont le même identifiant', path: ['counters'] })
  .refine((tracker) => (tracker.totalRows === undefined || tracker.row <= tracker.totalRows) && tracker.stitch <= tracker.totalStitches, {
    message: 'le rang ou la colonne dépasse la grille',
    path: ['row'],
  })

const sectionSchema = z.object({ id: z.string().min(1), name: z.string(), rows: dimension })

const unit = z.number().min(0).max(1)
const gridShape = {
  documentId: z.string().min(1),
  page: z.int().min(1).max(MAX_PAGES),
  box: z.object({ left: unit, top: unit, right: unit, bottom: unit }),
  columns: z.int(),
  rows: z.int(),
}
/** Le cadre, les comptes et les cases colorées suivent les règles du domaine (une seule définition de « grille valide »). */
const validPageGrid = (grid: Parameters<typeof createPageGrid>[0]): boolean => {
  try {
    createPageGrid(grid)
    return true
  } catch {
    return false
  }
}
const pageGridSchema = z
  .object({
    ...gridShape,
    id: z.string().min(1),
    name: z.string(),
    // Rangs tricotés sur la grille (v5) ; avant, la grille partait d'un rang du projet (`startRow`, converti à la lecture).
    done: z.int().min(0).max(MAX_OPEN_ROW).exactOptional(),
    startRow: z.int().min(1).exactOptional(),
    link: z.string().min(1).exactOptional(),
    marks: z.record(z.string(), z.string()).exactOptional(),
    // Lignes déplacées : leur validité (nombre, ordre, dans le cadre) est celle du domaine.
    columnCuts: z.array(z.number()).exactOptional(),
    rowCuts: z.array(z.number()).exactOptional(),
  })
  .refine(validPageGrid, { message: 'la grille du PDF est invalide' })
/** Avant les grilles multiples : une seule grille, sans nom ni rang de départ (sauvegardes v1 à v3). */
const legacyPageGridSchema = z
  .object(gridShape)
  .refine((grid) => validPageGrid({ ...grid, id: 'grille', name: 'Grille' }), { message: 'la grille du PDF est invalide' })

const readingSchema = z.object({
  documentId: z.string().min(1),
  page: z.int().min(1).max(MAX_PAGES),
  clipId: z.string().min(1).exactOptional(),
})

/** Les couleurs des marqueurs, sous la forme gardée par le domaine (affichées telles quelles en CSS). */
const markerColor = z.string().regex(/^#[0-9a-f]{6}$/)
const opacitySchema = z.int().min(MARKER_OPACITY.min).max(MARKER_OPACITY.max)
const markerStyleSchema = z.object({
  rowColor: markerColor,
  columnColor: markerColor,
  veilColor: markerColor,
  parity: z.boolean(),
  oddColor: markerColor,
  evenColor: markerColor,
})

const projectSchema = z
  .object({
    id: z.string().min(1),
    name: z.string(),
    tracker: trackerSchema,
    markers: z.array(z.object({ id: z.string().min(1), name: z.string(), color: hexColor, symbolId: z.string(), opacity: opacitySchema.exactOptional() })),
    markOpacity: z.record(markerColor, opacitySchema).exactOptional(),
    overrides: z.record(z.string(), z.string().nullable()),
    showRunCounts: z.boolean(),
    rowMode: z.enum(['band', 'inverted', 'off']),
    markerStyle: markerStyleSchema.exactOptional(),
    columnHidden: z.boolean().exactOptional(),
    // Absents des projets enregistrés avant les patrons écrits : le projet a alors une grille.
    hasChart: z.boolean().exactOptional(),
    sections: z.array(sectionSchema).exactOptional(),
    pageGrid: legacyPageGridSchema.exactOptional(),
    pageGrids: z.array(pageGridSchema).max(MAX_GRIDS).exactOptional(),
    activeGridId: z.string().min(1).exactOptional(),
    reading: readingSchema.exactOptional(),
    createdAt: z.number(),
    updatedAt: z.number(),
  })
  .refine((project) => hasUniqueIds(project.markers), { message: 'deux repères ont le même identifiant', path: ['markers'] })
  .refine((project) => hasUniqueIds(project.sections ?? []), {
    message: 'deux sections ont le même identifiant',
    path: ['sections'],
  })
  .refine((project) => !project.sections?.length || totalRowsOf(project.sections) === project.tracker.totalRows, {
    message: 'les sections ne totalisent pas les rangs du projet',
    path: ['sections'],
  })
  // Une sauvegarde d'avant les grilles multiples a une seule grille : on la range dans la liste avant de la contrôler.
  .transform((project): Project => migrateProject(project))
  .refine((project) => hasUniqueIds(project.pageGrids ?? []), {
    message: 'deux grilles ont le même identifiant',
    path: ['pageGrids'],
  })
  .refine(
    (project) => {
      const grids = project.pageGrids ?? []
      if (grids.length === 0) return project.activeGridId === undefined
      const active = grids.find((grid) => grid.id === project.activeGridId)
      return active !== undefined && active.columns === project.tracker.totalStitches
    },
    { message: 'la grille suivie est absente ou n’a pas les colonnes du suivi', path: ['activeGridId'] },
  )

/** Un nom de fichier fait au plus 255 caractères : au-delà, le fichier a été retouché. */
const MAX_DOCUMENT_NAME = 255

const documentSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  name: z.string().max(MAX_DOCUMENT_NAME),
  pageCount: z.int().min(1).max(MAX_PAGES),
  addedAt: z.number(),
  data: z.string(),
})

const clipSchema = z.object({
  id: z.string().min(1),
  documentId: z.string().min(1),
  name: z.string(),
  page: positiveInt,
  region: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
  createdAt: z.number(),
})

const strokeSchema = z.object({
  id: z.string().min(1),
  documentId: z.string().min(1),
  page: positiveInt,
  kind: z.enum(['pen', 'highlighter']),
  size: z.enum(['fine', 'medium', 'thick']),
  color: z.enum(INK_COLORS),
  points: z.array(z.object({ x: z.number(), y: z.number() })).min(1).max(MAX_STROKE_POINTS),
  zone: z.enum(['zone', 'notes']).exactOptional(),
  gridId: z.string().min(1).exactOptional(),
  createdAt: z.number(),
})

// PDF, captures et traits sont optionnels : une sauvegarde v1 n'a ni PDF ni captures, une v2 n'a pas de traits.
const headerSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: positiveInt,
  projects: z.array(z.unknown()),
  documents: z.array(z.unknown()).exactOptional(),
  clips: z.array(z.unknown()).exactOptional(),
  strokes: z.array(z.unknown()).exactOptional(),
})

/** Un PDF avec ses octets d'origine (le dépôt les garde à part des métadonnées). */
export interface BackupDocument {
  readonly document: PatternDocument
  readonly data: ArrayBuffer
}

/** Ce qui s'ajoute à l'état des projets : les PDF du patron, leurs captures de zone et leurs gribouillis. */
export interface BackupAttachments {
  readonly documents: readonly BackupDocument[]
  readonly clips: readonly Clip[]
  readonly strokes: readonly Stroke[]
}

export const NO_ATTACHMENTS: BackupAttachments = { documents: [], clips: [], strokes: [] }

export type ParsedBackup =
  | {
      readonly ok: true
      readonly projects: Project[]
      readonly documents: BackupDocument[]
      readonly clips: Clip[]
      readonly strokes: Stroke[]
    }
  | { readonly ok: false; readonly error: string }

/**
 * Vrai si les PDF, une fois en base64, feraient un fichier que l'import refuserait (`MAX_BACKUP_CHARS`) :
 * mieux vaut le dire à l'export que laisser croire à une sauvegarde qu'on ne pourra pas restaurer.
 */
export function willExceedBackupLimit(attachments: BackupAttachments): boolean {
  const chars = attachments.documents.reduce((sum, { data }) => sum + Math.ceil(data.byteLength / 3) * 4, 0)
  return chars + JSON_OVERHEAD_CHARS > MAX_BACKUP_CHARS
}

export function serializeBackup(
  projects: readonly Project[],
  now: number,
  attachments: BackupAttachments = NO_ATTACHMENTS,
): string {
  const documents = attachments.documents.map(({ document, data }) => ({ ...document, data: toBase64(data) }))
  return JSON.stringify(
    { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now, projects, documents, clips: attachments.clips, strokes: attachments.strokes },
    null,
    2,
  )
}

const fail = (error: string): ParsedBackup => ({ ok: false, error })

/** Un PDF commence par `%PDF-` ; la norme tolère quelques octets avant, dans le premier Ko. */
const PDF_HEADER_WINDOW = 1024
const isPdf = (data: ArrayBuffer): boolean =>
  new TextDecoder('latin1').decode(new Uint8Array(data, 0, Math.min(PDF_HEADER_WINDOW, data.byteLength))).includes('%PDF-')

const describeIssue = (error: z.ZodError): string => {
  const issue = error.issues[0]
  const where = issue?.path.length ? ` (${issue.path.join('.')})` : ''
  return `${where} : ${issue?.message ?? 'format inconnu'}.`
}

type Section<T> = { readonly ok: true; readonly items: T[] } | { readonly ok: false; readonly error: string }

function parseProjects(candidates: readonly unknown[]): Section<Project> {
  const items: Project[] = []
  const seen = new Set<string>()
  for (const [index, candidate] of candidates.entries()) {
    const parsed = projectSchema.safeParse(candidate)
    if (!parsed.success) return { ok: false, error: `Projet ${index + 1} invalide${describeIssue(parsed.error)}` }
    if (seen.has(parsed.data.id)) return { ok: false, error: `Identifiant de projet en double : ${parsed.data.id}.` }
    seen.add(parsed.data.id)
    items.push(parsed.data)
  }
  return { ok: true, items }
}

function parseDocuments(candidates: readonly unknown[], projectIds: ReadonlySet<string>): Section<BackupDocument> {
  const items: BackupDocument[] = []
  const seen = new Set<string>()
  for (const [index, candidate] of candidates.entries()) {
    const label = `PDF ${index + 1}`
    const parsed = documentSchema.safeParse(candidate)
    if (!parsed.success) return { ok: false, error: `${label} invalide${describeIssue(parsed.error)}` }
    const { data: encoded, ...document } = parsed.data
    if (seen.has(document.id)) return { ok: false, error: `Identifiant de PDF en double : ${document.id}.` }
    if (!projectIds.has(document.projectId)) return { ok: false, error: `${label} invalide : son projet n'est pas dans la sauvegarde.` }
    const data = fromBase64(encoded)
    if (data === undefined) return { ok: false, error: `${label} invalide : ses données sont illisibles.` }
    if (!isPdf(data)) return { ok: false, error: `${label} invalide : ce n'est pas un PDF.` }
    seen.add(document.id)
    items.push({ document, data })
  }
  return { ok: true, items }
}

function parseClips(candidates: readonly unknown[], documents: readonly BackupDocument[]): Section<Clip> {
  const pageCounts = new Map(documents.map(({ document }) => [document.id, document.pageCount]))
  const items: Clip[] = []
  const seen = new Set<string>()
  for (const [index, candidate] of candidates.entries()) {
    const label = `Capture ${index + 1}`
    const parsed = clipSchema.safeParse(candidate)
    if (!parsed.success) return { ok: false, error: `${label} invalide${describeIssue(parsed.error)}` }
    const raw = parsed.data
    if (seen.has(raw.id)) return { ok: false, error: `Identifiant de capture en double : ${raw.id}.` }
    const pageCount = pageCounts.get(raw.documentId)
    if (pageCount === undefined) return { ok: false, error: `${label} invalide : son PDF n'est pas dans la sauvegarde.` }
    if (raw.page > pageCount) return { ok: false, error: `${label} invalide : page ${raw.page} absente du PDF.` }
    try {
      // La règle de validité d'une zone est celle du domaine : on la réutilise plutôt que de la recopier.
      items.push(createClip({ ...raw, existing: [], now: raw.createdAt }))
    } catch {
      return { ok: false, error: `${label} invalide : la zone sort de la page ou est trop petite.` }
    }
    seen.add(raw.id)
  }
  return { ok: true, items }
}

function parseStrokes(candidates: readonly unknown[], documents: readonly BackupDocument[]): Section<Stroke> {
  if (candidates.length > MAX_STROKES) return { ok: false, error: 'Trop de traits dans la sauvegarde.' }
  const pageCounts = new Map(documents.map(({ document }) => [document.id, document.pageCount]))
  const items: Stroke[] = []
  const seen = new Set<string>()
  for (const [index, candidate] of candidates.entries()) {
    const label = `Trait ${index + 1}`
    const parsed = strokeSchema.safeParse(candidate)
    if (!parsed.success) return { ok: false, error: `${label} invalide${describeIssue(parsed.error)}` }
    const raw = parsed.data
    if (seen.has(raw.id)) return { ok: false, error: `Identifiant de trait en double : ${raw.id}.` }
    const pageCount = pageCounts.get(raw.documentId)
    if (pageCount === undefined) return { ok: false, error: `${label} invalide : son PDF n'est pas dans la sauvegarde.` }
    if (raw.page > pageCount) return { ok: false, error: `${label} invalide : page ${raw.page} absente du PDF.` }
    // Même règle que le dessin : points ramenés dans la page, élagués et plafonnés.
    items.push(createStroke({ ...raw, now: raw.createdAt }))
    seen.add(raw.id)
  }
  return { ok: true, items }
}

export function parseBackup(text: string): ParsedBackup {
  if (text.length > MAX_BACKUP_CHARS) return fail(BACKUP_TOO_LARGE)

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return fail("Ce fichier n'est pas du JSON valide.")
  }

  const header = headerSchema.safeParse(raw)
  if (!header.success) return fail("Ce fichier n'est pas une sauvegarde de Knitting.")
  if (header.data.version > BACKUP_VERSION) {
    return fail("Cette sauvegarde vient d'une version plus récente de l'application : mettez-la à jour pour l'importer.")
  }

  const projects = parseProjects(header.data.projects)
  if (!projects.ok) return fail(projects.error)
  const documents = parseDocuments(header.data.documents ?? [], new Set(projects.items.map((project) => project.id)))
  if (!documents.ok) return fail(documents.error)
  const clips = parseClips(header.data.clips ?? [], documents.items)
  if (!clips.ok) return fail(clips.error)
  const strokes = parseStrokes(header.data.strokes ?? [], documents.items)
  if (!strokes.ok) return fail(strokes.error)
  return { ok: true, projects: projects.items, documents: documents.items, clips: clips.items, strokes: strokes.items }
}
