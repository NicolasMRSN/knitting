// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { createRavelryHandler, RATE_LIMIT_PER_MINUTE, type RavelryEnv } from './ravelry'

/** Valeurs de test : rien de réel, rien lu de `.env.local`. */
const env: RavelryEnv = { RAVELRY_USERNAME: 'read-test-user', RAVELRY_PASSWORD: 'test-secret-value' }
const BASE = 'https://knitting.example'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function setup(options: { env?: Partial<RavelryEnv>; reply?: () => Response | Promise<Response>; now?: () => number } = {}) {
  const upstream = vi.fn<(input: string, init: RequestInit) => Promise<Response>>(async () => (options.reply ?? (() => json({ patterns: [] })))())
  const handle = createRavelryHandler({
    env: { ...env, ...options.env },
    fetch: (input, init) => upstream(String(input), init ?? {}),
    now: options.now ?? (() => 1_000_000),
  })
  const get = (path: string, headers: Record<string, string> = {}) => handle(new Request(`${BASE}${path}`, { headers }))
  return { upstream, handle, get }
}

describe('proxy Ravelry — routes', () => {
  it('relaie la recherche avec les seuls paramètres autorisés, authentifiée côté serveur', async () => {
    const { upstream, get } = setup()
    const response = await get('/api/ravelry/patterns/search?query=pull%20norv%C3%A9gien&page=2&page_size=20&sort=popularity&craft=knitting&evil=1')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ patterns: [] })
    const [url, init] = upstream.mock.calls[0] ?? []
    const called = new URL(url ?? '')
    expect(called.origin + called.pathname).toBe('https://api.ravelry.com/patterns/search.json')
    expect(called.searchParams.get('query')).toBe('pull norvégien')
    expect(called.searchParams.get('page')).toBe('2')
    expect(called.searchParams.get('page_size')).toBe('20')
    expect(called.searchParams.get('sort')).toBe('popularity')
    expect(called.searchParams.get('craft')).toBe('knitting')
    expect(called.searchParams.has('evil')).toBe(false)
    expect(new Headers(init?.headers).get('authorization')).toBe(`Basic ${btoa('read-test-user:test-secret-value')}`)
    expect(new Headers(init?.headers).get('user-agent')).toMatch(/knitting/i)
  })

  it('relaie la fiche d’un patron par son numéro', async () => {
    const { upstream, get } = setup({ reply: () => json({ pattern: { id: 123, name: 'Châle' } }) })
    const response = await get('/api/ravelry/patterns/123')
    expect(await response.json()).toEqual({ pattern: { id: 123, name: 'Châle' } })
    expect(upstream.mock.calls[0]?.[0]).toBe('https://api.ravelry.com/patterns/123.json')
  })

  it.each([
    ['/api/ravelry/patterns/abc'],
    ['/api/ravelry/patterns/12/../../x'],
    ['/api/ravelry/patterns/12345678901234567890'],
    ['/api/ravelry/people/me'],
    ['/api/ravelry/'],
    ['/api/other'],
    ['/'],
  ])('refuse le chemin %s sans appeler Ravelry', async (path) => {
    const { upstream, get } = setup()
    const response = await get(path)
    expect(response.status).toBe(404)
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([['POST'], ['PUT'], ['DELETE']])('refuse %s : lecture seule', async (method) => {
    const { upstream, handle } = setup()
    const response = await handle(new Request(`${BASE}/api/ravelry/patterns/search`, { method }))
    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET')
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([
    ['page=0'],
    ['page=-1'],
    ['page=x'],
    ['page_size=0'],
    ['page_size=500'],
    ['sort=drop%20table'],
    ['craft=../../x'],
    [`query=${'a'.repeat(201)}`],
  ])('refuse la recherche invalide (%s)', async (query) => {
    const { upstream, get } = setup()
    const response = await get(`/api/ravelry/patterns/search?${query}`)
    expect(response.status).toBe(400)
    expect(upstream).not.toHaveBeenCalled()
  })
})

describe('proxy Ravelry — secrets', () => {
  it('ne laisse jamais les identifiants dans une réponse, même quand Ravelry échoue', async () => {
    const { get } = setup({ reply: () => new Response('Unauthorized: read-test-user test-secret-value', { status: 401 }) })
    const response = await get('/api/ravelry/patterns/search')
    const text = await response.text()
    expect(response.status).toBe(502)
    expect(text).not.toContain('read-test-user')
    expect(text).not.toContain('test-secret-value')
  })

  it('répond 500 sans rien dire de la configuration quand les identifiants manquent', async () => {
    const { upstream, get } = setup({ env: { RAVELRY_USERNAME: '', RAVELRY_PASSWORD: '' } })
    const response = await get('/api/ravelry/patterns/search')
    expect(response.status).toBe(500)
    expect(await response.text()).not.toMatch(/RAVELRY|password|username/i)
    expect(upstream).not.toHaveBeenCalled()
  })
})

describe('proxy Ravelry — Ravelry en panne', () => {
  it('répond 502 quand Ravelry est injoignable', async () => {
    const { get } = setup({ reply: () => Promise.reject(new Error('réseau')) })
    expect((await get('/api/ravelry/patterns/1')).status).toBe(502)
  })

  it('transmet un patron introuvable en 404', async () => {
    const { get } = setup({ reply: () => new Response('', { status: 404 }) })
    expect((await get('/api/ravelry/patterns/999999')).status).toBe(404)
  })

  it('répond 502 pour une réponse qui n’est pas du JSON', async () => {
    const { get } = setup({ reply: () => new Response('<html>', { status: 200 }) })
    expect((await get('/api/ravelry/patterns/1')).status).toBe(502)
  })

  it('transmet un dépassement de quota de Ravelry en 429', async () => {
    const { get } = setup({ reply: () => new Response('', { status: 429 }) })
    expect((await get('/api/ravelry/patterns/1')).status).toBe(429)
  })
})

describe('proxy Ravelry — cache et débit', () => {
  it('garde une réponse quelques minutes : la même recherche n’appelle Ravelry qu’une fois', async () => {
    let now = 1_000_000
    const { upstream, get } = setup({ now: () => now })
    await get('/api/ravelry/patterns/search?query=chale')
    now += 60_000
    const again = await get('/api/ravelry/patterns/search?query=chale')
    expect(upstream).toHaveBeenCalledOnce()
    expect(again.headers.get('cache-control')).toMatch(/max-age=\d+/)
    now += 10 * 60_000
    await get('/api/ravelry/patterns/search?query=chale')
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('ne garde pas en cache une erreur', async () => {
    let fail = true
    const { upstream, get } = setup({ reply: () => (fail ? new Response('', { status: 500 }) : json({ patterns: [] })) })
    expect((await get('/api/ravelry/patterns/search?query=a')).status).toBe(502)
    fail = false
    expect((await get('/api/ravelry/patterns/search?query=a')).status).toBe(200)
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('limite le débit par client, et recommence à la minute suivante', async () => {
    let now = 1_000_000
    const { get } = setup({ now: () => now })
    for (let call = 0; call < RATE_LIMIT_PER_MINUTE; call++) {
      expect((await get(`/api/ravelry/patterns/${call + 1}`, { 'cf-connecting-ip': '1.2.3.4' })).status).toBe(200)
    }
    const limited = await get('/api/ravelry/patterns/9999', { 'cf-connecting-ip': '1.2.3.4' })
    expect(limited.status).toBe(429)
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
    expect((await get('/api/ravelry/patterns/9999', { 'cf-connecting-ip': '5.6.7.8' })).status).toBe(200)
    now += 61_000
    expect((await get('/api/ravelry/patterns/9999', { 'cf-connecting-ip': '1.2.3.4' })).status).toBe(200)
  })

  it('une réponse venue du cache compte quand même pour le débit', async () => {
    const { get } = setup()
    for (let call = 0; call < RATE_LIMIT_PER_MINUTE; call++) await get('/api/ravelry/patterns/1', { 'cf-connecting-ip': '1.1.1.1' })
    expect((await get('/api/ravelry/patterns/1', { 'cf-connecting-ip': '1.1.1.1' })).status).toBe(429)
  })

  it('borne le cache : jamais plus de réponses gardées que la limite', async () => {
    const { upstream, get } = setup()
    for (let id = 1; id <= 5; id++) await get(`/api/ravelry/patterns/${id}`, { 'cf-connecting-ip': `10.0.0.${id}` })
    expect(upstream).toHaveBeenCalledTimes(5)
  })
})

describe('proxy Ravelry — CORS (PWA servie depuis un autre domaine)', () => {
  const PWA = 'https://tricot.example'

  it("répond à l'origine autorisée, et à elle seule", async () => {
    const { get } = setup({ env: { ALLOWED_ORIGIN: PWA } })
    const allowed = await get('/api/ravelry/patterns/1', { origin: PWA })
    expect(allowed.headers.get('access-control-allow-origin')).toBe(PWA)
    expect(allowed.headers.get('vary')).toMatch(/origin/i)
    const other = await get('/api/ravelry/patterns/2', { origin: 'https://autre.example' })
    expect(other.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('met aussi les en-têtes sur les erreurs, pour que la PWA puisse les lire', async () => {
    const { get } = setup({ env: { ALLOWED_ORIGIN: PWA } })
    const refused = await get('/api/ravelry/patterns/abc', { origin: PWA })
    expect(refused.status).toBe(404)
    expect(refused.headers.get('access-control-allow-origin')).toBe(PWA)
  })

  it("n'ajoute rien quand aucune origine n'est configurée (même domaine)", async () => {
    const { get } = setup()
    const response = await get('/api/ravelry/patterns/1', { origin: PWA })
    expect(response.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('ne laisse jamais « * » : une origine configurée avec un joker est ignorée', async () => {
    const { get } = setup({ env: { ALLOWED_ORIGIN: '*' } })
    const response = await get('/api/ravelry/patterns/1', { origin: 'https://autre.example' })
    expect(response.headers.get('access-control-allow-origin')).toBeNull()
  })
})
