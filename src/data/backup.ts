import { z } from 'zod'
import type { Project } from '../domain/projects'

/**
 * Sauvegarde JSON (ADR-0005) : le seul moyen de survivre à une purge du stockage du navigateur et
 * de passer d'un appareil à l'autre sans compte. Le fichier vient de l'extérieur : on le valide
 * entièrement avant de toucher à la base (jamais de confiance aveugle).
 */
export const BACKUP_FORMAT = 'knitting-backup'
export const BACKUP_VERSION = 1
/** Garde-fou : une sauvegarde d'état (sans PDF) pèse quelques dizaines de Ko. */
export const MAX_BACKUP_CHARS = 20_000_000
export const BACKUP_TOO_LARGE = 'Ce fichier est trop volumineux pour être une sauvegarde.'

const positiveInt = z.int().min(1)
// Un compteur créé avant le premier rang a startRow = 0 (makeManualCounter par défaut) : on l'accepte.
const counterBase = { id: z.string().min(1), name: z.string(), startRow: z.int().min(0) }

const counterSchema = z.discriminatedUnion('kind', [
  z.object({ ...counterBase, kind: z.literal('manual'), value: z.int() }),
  z.object({ ...counterBase, kind: z.literal('follow'), every: positiveInt.exactOptional() }),
  z.object({ ...counterBase, kind: z.literal('rule'), every: positiveInt, times: positiveInt }),
])

const trackerSchema = z
  .object({
    row: positiveInt,
    stitch: positiveInt,
    totalRows: positiveInt,
    totalStitches: positiveInt,
    counters: z.array(counterSchema),
  })
  .refine((tracker) => tracker.row <= tracker.totalRows && tracker.stitch <= tracker.totalStitches, {
    message: 'le rang ou la colonne dépasse la grille',
    path: ['row'],
  })

const projectSchema = z.object({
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

const headerSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: positiveInt,
  projects: z.array(z.unknown()),
})

export type ParsedBackup =
  | { readonly ok: true; readonly projects: Project[] }
  | { readonly ok: false; readonly error: string }

export function serializeBackup(projects: readonly Project[], now: number): string {
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now, projects }, null, 2)
}

const fail = (error: string): ParsedBackup => ({ ok: false, error })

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

  const projects: Project[] = []
  const seen = new Set<string>()
  for (const [index, candidate] of header.data.projects.entries()) {
    const parsed = projectSchema.safeParse(candidate)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      const where = issue?.path.length ? ` (${issue.path.join('.')})` : ''
      return fail(`Projet ${index + 1} invalide${where} : ${issue?.message ?? 'format inconnu'}.`)
    }
    if (seen.has(parsed.data.id)) return fail(`Identifiant de projet en double : ${parsed.data.id}.`)
    seen.add(parsed.data.id)
    projects.push(parsed.data)
  }
  return { ok: true, projects }
}
