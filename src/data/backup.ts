import { z } from 'zod'
import { createClip, type Clip, type PatternDocument } from '../domain/documents'
import type { Project } from '../domain/projects'
import { fromBase64, toBase64 } from './base64'

/**
 * Sauvegarde JSON (ADR-0005) : le seul moyen de survivre à une purge du stockage du navigateur et
 * de passer d'un appareil à l'autre sans compte. Le fichier vient de l'extérieur : on le valide
 * entièrement avant de toucher à la base (jamais de confiance aveugle).
 */
export const BACKUP_FORMAT = 'knitting-backup'
/** v1 : projets seuls ; v2 : + PDF (en base64) et captures de zone. Les fichiers v1 restent importables. */
export const BACKUP_VERSION = 2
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
/** Bornes larges mais finies : un fichier abîmé ou retouché ne doit pas figer l'écran (grille ou bandeau de pages). */
const MAX_DIMENSION = 10_000
const dimension = z.int().min(1).max(MAX_DIMENSION)
const MAX_PAGES = 10_000
// Un compteur créé avant le premier rang a startRow = 0 (makeManualCounter par défaut) : on l'accepte.
const counterBase = { id: z.string().min(1), name: z.string(), startRow: z.int().min(0) }

const counterSchema = z.discriminatedUnion('kind', [
  z.object({ ...counterBase, kind: z.literal('manual'), value: z.int().min(0) }),
  z.object({ ...counterBase, kind: z.literal('follow'), every: positiveInt.exactOptional() }),
  z.object({ ...counterBase, kind: z.literal('rule'), every: positiveInt, times: positiveInt }),
])

const hasUniqueIds = (items: readonly { readonly id: string }[]): boolean =>
  new Set(items.map((item) => item.id)).size === items.length

const trackerSchema = z
  .object({
    row: positiveInt,
    stitch: positiveInt,
    totalRows: dimension,
    totalStitches: dimension,
    counters: z.array(counterSchema),
  })
  .refine((tracker) => hasUniqueIds(tracker.counters), { message: 'deux compteurs ont le même identifiant', path: ['counters'] })
  .refine((tracker) => tracker.row <= tracker.totalRows && tracker.stitch <= tracker.totalStitches, {
    message: 'le rang ou la colonne dépasse la grille',
    path: ['row'],
  })

const projectSchema = z
  .object({
    id: z.string().min(1),
    name: z.string(),
    tracker: trackerSchema,
    markers: z.array(z.object({ id: z.string().min(1), name: z.string(), color: z.string(), symbolId: z.string() })),
    overrides: z.record(z.string(), z.string().nullable()),
    showRunCounts: z.boolean(),
    rowMode: z.enum(['band', 'inverted', 'off']),
    createdAt: z.number(),
    updatedAt: z.number(),
  })
  .refine((project) => hasUniqueIds(project.markers), { message: 'deux repères ont le même identifiant', path: ['markers'] })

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

// PDF et captures sont optionnels : une sauvegarde v1 n'en a pas.
const headerSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: positiveInt,
  projects: z.array(z.unknown()),
  documents: z.array(z.unknown()).exactOptional(),
  clips: z.array(z.unknown()).exactOptional(),
})

/** Un PDF avec ses octets d'origine (le dépôt les garde à part des métadonnées). */
export interface BackupDocument {
  readonly document: PatternDocument
  readonly data: ArrayBuffer
}

/** Ce qui s'ajoute à l'état des projets : les PDF du patron et leurs captures de zone. */
export interface BackupAttachments {
  readonly documents: readonly BackupDocument[]
  readonly clips: readonly Clip[]
}

export const NO_ATTACHMENTS: BackupAttachments = { documents: [], clips: [] }

export type ParsedBackup =
  | {
      readonly ok: true
      readonly projects: Project[]
      readonly documents: BackupDocument[]
      readonly clips: Clip[]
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
    { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now, projects, documents, clips: attachments.clips },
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
  return { ok: true, projects: projects.items, documents: documents.items, clips: clips.items }
}
