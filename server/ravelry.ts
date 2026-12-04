/**
 * Proxy Ravelry (ADR-0004). Une fonction pure `Request → Response` : le même code tourne dans un
 * Cloudflare Worker, une fonction serverless ou un test. Les identifiants viennent de l'environnement
 * du serveur et ne sortent jamais d'ici : ni dans une réponse, ni dans un journal.
 *
 * Surface volontairement étroite : lecture seule, deux chemins, paramètres en liste blanche.
 */

export interface RavelryEnv {
  readonly RAVELRY_USERNAME: string
  readonly RAVELRY_PASSWORD: string
  /** L'origine de la PWA quand elle n'est pas sur le même domaine que le proxy (une seule, jamais « * »). */
  readonly ALLOWED_ORIGIN?: string
}

export interface RavelryHandlerOptions {
  readonly env: RavelryEnv
  /** Injectable pour les tests. */
  readonly fetch?: (input: string, init?: RequestInit) => Promise<Response>
  readonly now?: () => number
}

export const RATE_LIMIT_PER_MINUTE = 30
const CACHE_TTL_MS = 5 * 60_000
const CACHE_MAX_ENTRIES = 200
const RATE_WINDOW_MS = 60_000
/** Une table de compteurs qui ne grossit pas sans fin : au-delà, on repart de zéro. */
const RATE_MAX_CLIENTS = 5_000
const UPSTREAM_TIMEOUT_MS = 8_000
const UPSTREAM = 'https://api.ravelry.com'
const USER_AGENT = 'knitting-pwa/0.1 (+https://github.com/NicolasMRSN/knitting)'

const SORTS = new Set(['best', 'recently-popular', 'popularity', 'newest', 'name', 'rating', 'favorites', 'projects'])
const CRAFTS = new Set(['knitting', 'crochet', 'machine-knitting', 'loom-knitting'])
const MAX_QUERY_LENGTH = 200
const MAX_PAGE = 1_000
const MAX_PAGE_SIZE = 50
const PATTERN_PATH = /^\/api\/ravelry\/patterns\/(\d{1,12})$/
const SEARCH_PATH = '/api/ravelry/patterns/search'

interface CacheEntry {
  readonly body: string
  readonly expires: number
}

const reply = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } })

const failure = (status: number, message: string, headers: Record<string, string> = {}): Response => reply(status, { error: message }, headers)

/** Les paramètres de recherche acceptés, validés ; `null` quand l'un est invalide. */
function searchParameters(input: URLSearchParams): URLSearchParams | null {
  const output = new URLSearchParams()
  const query = input.get('query')
  if (query !== null) {
    if (query.length > MAX_QUERY_LENGTH) return null
    output.set('query', query)
  }
  for (const [name, max] of [['page', MAX_PAGE], ['page_size', MAX_PAGE_SIZE]] as const) {
    const value = input.get(name)
    if (value === null) continue
    if (!/^\d{1,6}$/.test(value) || Number(value) < 1 || Number(value) > max) return null
    output.set(name, value)
  }
  const sort = input.get('sort')
  if (sort !== null) {
    if (!SORTS.has(sort)) return null
    output.set('sort', sort)
  }
  const craft = input.get('craft')
  if (craft !== null) {
    if (!CRAFTS.has(craft)) return null
    output.set('craft', craft)
  }
  return output
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return request.headers.get('cf-connecting-ip') ?? forwarded ?? 'inconnu'
}

export function createRavelryHandler({ env, fetch: upstreamFetch = (input, init) => fetch(input, init), now = Date.now }: RavelryHandlerOptions) {
  const cache = new Map<string, CacheEntry>()
  const windows = new Map<string, { start: number; count: number }>()

  /** Compte l'appel ; renvoie le nombre de secondes à attendre quand le client dépasse la limite. */
  function limit(key: string): number | null {
    const at = now()
    if (windows.size >= RATE_MAX_CLIENTS && !windows.has(key)) windows.clear()
    const current = windows.get(key)
    if (!current || at - current.start >= RATE_WINDOW_MS) {
      windows.set(key, { start: at, count: 1 })
      return null
    }
    current.count += 1
    return current.count > RATE_LIMIT_PER_MINUTE ? Math.max(1, Math.ceil((current.start + RATE_WINDOW_MS - at) / 1000)) : null
  }

  function remember(key: string, body: string): void {
    if (cache.size >= CACHE_MAX_ENTRIES) {
      const oldest = cache.keys().next().value
      if (oldest !== undefined) cache.delete(oldest)
    }
    cache.set(key, { body, expires: now() + CACHE_TTL_MS })
  }

  async function relay(path: string): Promise<Response> {
    const cached = cache.get(path)
    if (cached && cached.expires > now()) return ok(cached.body)
    cache.delete(path)
    let response: Response
    try {
      response = await upstreamFetch(`${UPSTREAM}${path}`, {
        headers: {
          authorization: `Basic ${btoa(`${env.RAVELRY_USERNAME}:${env.RAVELRY_PASSWORD}`)}`,
          'user-agent': USER_AGENT,
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      })
    } catch {
      return failure(502, 'Ravelry ne répond pas.')
    }
    if (response.status === 404) return failure(404, 'Introuvable sur Ravelry.')
    if (response.status === 429) return failure(429, 'Ravelry limite les appels : réessayez dans un moment.', { 'retry-after': '60' })
    if (!response.ok) return failure(502, 'Ravelry a refusé la demande.')
    const text = await response.text()
    try {
      JSON.parse(text)
    } catch {
      return failure(502, 'Réponse inattendue de Ravelry.')
    }
    remember(path, text)
    return ok(text)
  }

  /** Autorise la lecture de la réponse par la PWA, si elle vient de l'origine configurée. */
  function withCors(request: Request, response: Response): Response {
    const allowed = env.ALLOWED_ORIGIN
    if (!allowed || allowed === '*' || request.headers.get('origin') !== allowed) return response
    const headers = new Headers(response.headers)
    headers.set('access-control-allow-origin', allowed)
    headers.append('vary', 'Origin')
    return new Response(response.body, { status: response.status, headers })
  }

  async function route(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const isSearch = url.pathname === SEARCH_PATH
    const pattern = PATTERN_PATH.exec(url.pathname)
    if (!isSearch && !pattern) return failure(404, 'Chemin inconnu.')
    if (request.method !== 'GET') return failure(405, 'Lecture seule.', { allow: 'GET' })
    if (!env.RAVELRY_USERNAME || !env.RAVELRY_PASSWORD) return failure(500, 'Service indisponible.')
    const wait = limit(clientKey(request))
    if (wait !== null) return failure(429, 'Trop de demandes : réessayez dans un moment.', { 'retry-after': String(wait) })

    if (pattern) return relay(`/patterns/${pattern[1]}.json`)
    const parameters = searchParameters(url.searchParams)
    if (!parameters) return failure(400, 'Recherche invalide.')
    const search = parameters.toString()
    return relay(`/patterns/search.json${search ? `?${search}` : ''}`)
  }

  return async function handle(request: Request): Promise<Response> {
    return withCors(request, await route(request))
  }
}

const ok = (body: string): Response =>
  new Response(body, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${CACHE_TTL_MS / 1000}` } })
