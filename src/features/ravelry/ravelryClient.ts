import { z } from 'zod'
import {
  PatternSourceError,
  type PatternDetails,
  type PatternPage,
  type PatternQuery,
  type PatternSource,
  type PatternSummary,
} from '../../domain/patternsource'

const LIBRARY = 'https://www.ravelry.com/patterns/library/'
const PERMALINK = /^[a-z0-9][a-z0-9-]*$/i

const name = z.object({ name: z.string() })
const summarySchema = z.object({
  id: z.int().positive(),
  name: z.string(),
  permalink: z.string().nullish(),
  free: z.boolean().nullish(),
  designer: name.nullish(),
  pattern_author: name.nullish(),
  first_photo: z.object({ small_url: z.string().nullish(), square_url: z.string().nullish() }).nullish(),
})
const detailsSchema = summarySchema.extend({
  craft: name.nullish(),
  yarn_weight: name.nullish(),
  difficulty_average: z.number().nullish(),
  gauge_description: z.string().nullish(),
  pattern_needle_sizes: z.array(name).nullish(),
})
const searchSchema = z.object({
  patterns: z.array(summarySchema),
  paginator: z.object({ page: z.int(), page_count: z.int(), results: z.int() }).nullish(),
})
const showSchema = z.object({ pattern: detailsSchema })

type Summary = z.infer<typeof summarySchema>

/** Une photo n'est montrée qu'en https : le contenu vient d'un tiers. */
const safePhoto = (url: string | null | undefined): string | null => (url?.startsWith('https://') ? url : null)

/** Le lien vers Ravelry est reconstruit d'un identifiant sûr : jamais une adresse prise telle quelle dans la réponse. */
const libraryUrl = (summary: Summary): string =>
  `${LIBRARY}${summary.permalink && PERMALINK.test(summary.permalink) ? summary.permalink : summary.id}`

function summaryOf(summary: Summary): PatternSummary {
  return {
    id: summary.id,
    name: summary.name,
    designer: summary.designer?.name ?? summary.pattern_author?.name ?? null,
    photoUrl: safePhoto(summary.first_photo?.small_url ?? summary.first_photo?.square_url),
    free: summary.free ?? false,
    url: libraryUrl(summary),
  }
}

interface RavelrySourceOptions {
  /** Où tourne le proxy (ADR-0004) ; vide : le même domaine que la PWA. */
  readonly baseUrl?: string
  readonly fetch?: (input: string) => Promise<Response>
}

/**
 * Ravelry vu par la PWA : on parle au proxy, jamais à Ravelry. Chaque réponse est validée (le contenu
 * est celui d'un tiers) et ramenée à ce qu'on affiche ; tout échec devient une `PatternSourceError`.
 */
export function createRavelrySource({ baseUrl = '', fetch: send = (input) => fetch(input) }: RavelrySourceOptions = {}): PatternSource {
  async function load<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    let response: Response
    try {
      response = await send(`${baseUrl}/api/ravelry${path}`)
    } catch {
      throw new PatternSourceError('offline')
    }
    if (response.status === 404) throw new PatternSourceError('not-found')
    if (response.status === 429) throw new PatternSourceError('rate-limited')
    if (!response.ok) throw new PatternSourceError('unavailable')
    const parsed = schema.safeParse(await response.json().catch(() => null))
    if (!parsed.success) throw new PatternSourceError('invalid-response')
    return parsed.data
  }

  return {
    async search({ query, page, pageSize, sort }: PatternQuery): Promise<PatternPage> {
      const parameters = new URLSearchParams()
      if (query) parameters.set('query', query)
      if (page !== undefined) parameters.set('page', String(page))
      if (pageSize !== undefined) parameters.set('page_size', String(pageSize))
      if (sort) parameters.set('sort', sort)
      const suffix = parameters.size > 0 ? `?${parameters}` : ''
      const result = await load(`/patterns/search${suffix}`, searchSchema)
      return {
        patterns: result.patterns.map(summaryOf),
        page: result.paginator?.page ?? 1,
        pageCount: result.paginator?.page_count ?? 1,
        total: result.paginator?.results ?? 0,
      }
    },

    async get(id: number): Promise<PatternDetails> {
      if (!Number.isInteger(id) || id < 1) throw new PatternSourceError('not-found')
      const { pattern } = await load(`/patterns/${id}`, showSchema)
      return {
        ...summaryOf(pattern),
        craft: pattern.craft?.name ?? null,
        yarnWeight: pattern.yarn_weight?.name ?? null,
        difficulty: pattern.difficulty_average ?? null,
        gauge: pattern.gauge_description ?? null,
        needles: (pattern.pattern_needle_sizes ?? []).map((needle) => needle.name),
      }
    },
  }
}
