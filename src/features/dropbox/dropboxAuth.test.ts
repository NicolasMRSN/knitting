// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { SyncError } from '../../domain/sync'
import { createDropboxAuth, memoryTokenStore, parseTokens, type DropboxTokens } from './dropboxAuth'

class MemoryStorage implements Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  readonly items = new Map<string, string>()
  getItem = (key: string) => this.items.get(key) ?? null
  setItem = (key: string, value: string) => void this.items.set(key, value)
  removeItem = (key: string) => void this.items.delete(key)
}

const tokenResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const REDIRECT = 'https://knitting.example/dropbox'

function setup(options: { now?: () => number; reply?: () => Response | Promise<Response>; tokens?: DropboxTokens } = {}) {
  const calls: { url: string; body: URLSearchParams }[] = []
  const store = memoryTokenStore(options.tokens)
  const pending = new MemoryStorage()
  const auth = createDropboxAuth({
    appKey: 'cle-publique',
    redirectUri: REDIRECT,
    store,
    pending,
    now: options.now ?? (() => 1_000_000),
    fetch: async (input, init) => {
      calls.push({ url: String(input), body: new URLSearchParams(String(init?.body ?? '')) })
      return (options.reply ?? (() => tokenResponse({ access_token: 'acces', refresh_token: 'renouveau', expires_in: 14400 })))()
    },
  })
  return { auth, store, pending, calls }
}

describe('connexion à Dropbox', () => {
  it('prépare l’autorisation : un état et un vérificateur gardés le temps de l’aller-retour', async () => {
    const { auth, pending } = setup()
    const url = new URL(await auth.begin())
    expect(url.searchParams.get('client_id')).toBe('cle-publique')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    const saved = JSON.parse(pending.getItem('knitting.dropbox.pending') ?? '{}') as { state: string; verifier: string }
    expect(url.searchParams.get('state')).toBe(saved.state)
    expect(saved.verifier.length).toBeGreaterThanOrEqual(43)
    expect(url.search).not.toContain(saved.verifier)
  })

  it('échange le code contre des jetons avec le vérificateur, les garde, et oublie l’aller-retour', async () => {
    const { auth, store, pending, calls } = setup()
    const url = new URL(await auth.begin())
    const state = url.searchParams.get('state') ?? ''
    const verifier = (JSON.parse(pending.getItem('knitting.dropbox.pending') ?? '{}') as { verifier: string }).verifier
    await auth.complete(`${REDIRECT}?code=LECODE&state=${state}`)
    expect(Object.fromEntries(calls[0]?.body ?? [])).toEqual({
      code: 'LECODE',
      grant_type: 'authorization_code',
      code_verifier: verifier,
      client_id: 'cle-publique',
      redirect_uri: REDIRECT,
    })
    expect(calls[0]?.url).toBe('https://api.dropboxapi.com/oauth2/token')
    expect(store.load()).toEqual({ accessToken: 'acces', refreshToken: 'renouveau', expiresAt: 1_000_000 + 14400 * 1000 })
    expect(pending.getItem('knitting.dropbox.pending')).toBeNull()
  })

  it('refuse un retour dont l’état n’est pas le nôtre, sans appeler Dropbox', async () => {
    const { auth, store, calls } = setup()
    await auth.begin()
    await expect(auth.complete(`${REDIRECT}?code=LECODE&state=pirate`)).rejects.toMatchObject({ failure: 'unauthorized' })
    expect(calls).toHaveLength(0)
    expect(store.load()).toBeNull()
  })

  it('refuse un retour dont l’autorisation en cours est illisible', async () => {
    const { auth, pending, calls } = setup()
    pending.setItem('knitting.dropbox.pending', 'pas du json')
    await expect(auth.complete(`${REDIRECT}?code=X&state=x`)).rejects.toMatchObject({ failure: 'unauthorized' })
    expect(calls).toHaveLength(0)
  })

  it('refuse un retour sans autorisation en cours', async () => {
    const { auth, calls } = setup()
    await expect(auth.complete(`${REDIRECT}?code=LECODE&state=x`)).rejects.toMatchObject({ failure: 'unauthorized' })
    expect(calls).toHaveLength(0)
  })

  it('un refus de l’utilisatrice ne garde rien', async () => {
    const { auth, store, pending } = setup()
    const state = new URL(await auth.begin()).searchParams.get('state')
    await expect(auth.complete(`${REDIRECT}?error=access_denied&state=${state}`)).rejects.toMatchObject({ failure: 'unauthorized' })
    expect(store.load()).toBeNull()
    expect(pending.getItem('knitting.dropbox.pending')).toBeNull()
  })

  it('un échange refusé par Dropbox ne garde rien', async () => {
    const { auth, store } = setup({ reply: () => tokenResponse({ error: 'invalid_grant' }, 400) })
    const state = new URL(await auth.begin()).searchParams.get('state')
    await expect(auth.complete(`${REDIRECT}?code=X&state=${state}`)).rejects.toMatchObject({ failure: 'unauthorized' })
    expect(store.load()).toBeNull()
  })

  it('une réponse sans jeton est inutilisable', async () => {
    const { auth } = setup({ reply: () => tokenResponse({ hello: 'world' }) })
    const state = new URL(await auth.begin()).searchParams.get('state')
    await expect(auth.complete(`${REDIRECT}?code=X&state=${state}`)).rejects.toMatchObject({ failure: 'unavailable' })
  })

  it('« hors ligne » quand le réseau échoue', async () => {
    const { auth } = setup({ reply: () => Promise.reject(new TypeError('Failed to fetch')) })
    const state = new URL(await auth.begin()).searchParams.get('state')
    await expect(auth.complete(`${REDIRECT}?code=X&state=${state}`)).rejects.toMatchObject({ failure: 'offline' })
  })
})

describe('jeton d’accès', () => {
  const valid: DropboxTokens = { accessToken: 'acces', refreshToken: 'renouveau', expiresAt: 2_000_000 }

  it('n’est pas connecté tant qu’il n’y a pas de jetons', async () => {
    const { auth } = setup()
    expect(auth.connected()).toBe(false)
    await expect(auth.accessToken()).rejects.toBeInstanceOf(SyncError)
  })

  it('rend le jeton tant qu’il vaut encore plus d’une minute', async () => {
    const { auth, calls } = setup({ tokens: valid, now: () => 1_000_000 })
    expect(auth.connected()).toBe(true)
    expect(await auth.accessToken()).toBe('acces')
    expect(calls).toHaveLength(0)
  })

  it('le renouvelle un peu avant la fin, et garde le même renouvellement', async () => {
    const { auth, store, calls } = setup({
      tokens: valid,
      now: () => 1_950_000,
      reply: () => tokenResponse({ access_token: 'neuf', expires_in: 14400 }),
    })
    expect(await auth.accessToken()).toBe('neuf')
    expect(Object.fromEntries(calls[0]?.body ?? [])).toEqual({ grant_type: 'refresh_token', refresh_token: 'renouveau', client_id: 'cle-publique' })
    expect(store.load()).toEqual({ accessToken: 'neuf', refreshToken: 'renouveau', expiresAt: 1_950_000 + 14400 * 1000 })
  })

  it('oublie tout quand Dropbox refuse le renouvellement : il faut se reconnecter', async () => {
    const { auth, store } = setup({ tokens: valid, now: () => 3_000_000, reply: () => tokenResponse({ error: 'invalid_grant' }, 400) })
    await expect(auth.accessToken()).rejects.toMatchObject({ failure: 'unauthorized' })
    expect(store.load()).toBeNull()
  })

  it('garde les jetons quand le renouvellement échoue faute de réseau', async () => {
    const { auth, store } = setup({ tokens: valid, now: () => 3_000_000, reply: () => Promise.reject(new TypeError('Failed to fetch')) })
    await expect(auth.accessToken()).rejects.toMatchObject({ failure: 'offline' })
    expect(store.load()).toEqual(valid)
  })

  it('ne lance qu’un renouvellement à la fois', async () => {
    const { auth, calls } = setup({ tokens: valid, now: () => 3_000_000, reply: () => tokenResponse({ access_token: 'neuf', expires_in: 14400 }) })
    const tokens = await Promise.all([auth.accessToken(), auth.accessToken(), auth.accessToken()])
    expect(tokens).toEqual(['neuf', 'neuf', 'neuf'])
    expect(calls).toHaveLength(1)
  })

  it('se déconnecte : oublie les jetons et demande à Dropbox de les révoquer', async () => {
    const revoke = vi.fn()
    const store = memoryTokenStore(valid)
    const auth = createDropboxAuth({
      appKey: 'k',
      redirectUri: REDIRECT,
      store,
      pending: new MemoryStorage(),
      now: () => 1_000_000,
      fetch: async (input, init) => {
        revoke(String(input), new Headers(init?.headers).get('authorization'))
        return new Response('{}')
      },
    })
    await auth.disconnect()
    expect(store.load()).toBeNull()
    expect(revoke).toHaveBeenCalledWith('https://api.dropboxapi.com/2/auth/token/revoke', 'Bearer acces')
  })

  it('se déconnecte même quand la révocation échoue', async () => {
    const store = memoryTokenStore(valid)
    const auth = createDropboxAuth({
      appKey: 'k',
      redirectUri: REDIRECT,
      store,
      pending: new MemoryStorage(),
      now: () => 1_000_000,
      fetch: () => Promise.reject(new TypeError('hors ligne')),
    })
    await auth.disconnect()
    expect(store.load()).toBeNull()
  })
})

describe('jetons enregistrés', () => {
  it('relit des jetons valides', () => {
    expect(parseTokens('{"accessToken":"a","refreshToken":"r","expiresAt":5}')).toEqual({ accessToken: 'a', refreshToken: 'r', expiresAt: 5 })
  })

  it.each([['pas du json'], ['{}'], ['{"accessToken":"","refreshToken":"r","expiresAt":5}'], ['{"accessToken":"a","refreshToken":"r","expiresAt":"x"}'], [null]])(
    'ignore %s',
    (text) => {
      expect(parseTokens(text)).toBeNull()
    },
  )
})
