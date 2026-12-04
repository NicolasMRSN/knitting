import { z } from 'zod'
import { SyncError } from '../../domain/sync'
import { authorizeUrl, challengeFor, randomToken, readRedirect } from './pkce'

const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token'
const REVOKE_URL = 'https://api.dropboxapi.com/2/auth/token/revoke'
const PENDING_KEY = 'knitting.dropbox.pending'
const TOKENS_KEY = 'knitting.dropbox'
/** On renouvelle le jeton une minute avant sa fin : jamais un envoi qui part avec un jeton périmé. */
const RENEW_MARGIN_MS = 60_000

export interface DropboxTokens {
  readonly accessToken: string
  readonly refreshToken: string
  /** Fin de validité du jeton d'accès, en millisecondes. */
  readonly expiresAt: number
}

const tokensSchema = z.object({ accessToken: z.string().min(1), refreshToken: z.string().min(1), expiresAt: z.number() })
const pendingSchema = z.object({ state: z.string().min(1), verifier: z.string().min(1) })
const grantSchema = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1).optional(), expires_in: z.number().positive() })

/** Ce qu'on a enregistré vient du disque : on le valide avant de s'en servir. */
export function parseTokens(text: string | null): DropboxTokens | null {
  if (text === null) return null
  try {
    const parsed = tokensSchema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function parseJson(text: string | null): unknown {
  try {
    return JSON.parse(text ?? 'null')
  } catch {
    return null
  }
}

export interface TokenStore {
  load(): DropboxTokens | null
  save(tokens: DropboxTokens): void
  clear(): void
}

export function memoryTokenStore(initial: DropboxTokens | null = null): TokenStore {
  let tokens = initial
  return {
    load: () => tokens,
    save: (next) => void (tokens = next),
    clear: () => void (tokens = null),
  }
}

/** Les jetons restent sur cet appareil (localStorage) : ils ne sont ni exportés, ni dans la sauvegarde JSON. */
export function storageTokenStore(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): TokenStore {
  return {
    load: () => parseTokens(storage.getItem(TOKENS_KEY)),
    save: (tokens) => storage.setItem(TOKENS_KEY, JSON.stringify(tokens)),
    clear: () => storage.removeItem(TOKENS_KEY),
  }
}

export interface DropboxAuthOptions {
  /** La clé de l'application Dropbox : publique. */
  readonly appKey: string
  readonly redirectUri: string
  readonly store: TokenStore
  /** Où garder l'état et le vérificateur le temps de l'aller-retour (sessionStorage). */
  readonly pending: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  readonly fetch?: (input: string, init?: RequestInit) => Promise<Response>
  readonly now?: () => number
}

export interface DropboxAuth {
  connected(): boolean
  /** Adresse où envoyer l'utilisatrice pour autoriser l'application. */
  begin(): Promise<string>
  /** À l'adresse de retour : échange le code contre des jetons. */
  complete(address: string): Promise<void>
  /** Un jeton d'accès valide, renouvelé au besoin ; `unauthorized` quand il faut se reconnecter. */
  accessToken(): Promise<string>
  disconnect(): Promise<void>
}

export function createDropboxAuth({ appKey, redirectUri, store, pending, fetch: send = (input, init) => fetch(input, init), now = Date.now }: DropboxAuthOptions): DropboxAuth {
  let renewing: Promise<string> | null = null

  async function token(parameters: Record<string, string>): Promise<z.infer<typeof grantSchema>> {
    let response: Response
    try {
      response = await send(TOKEN_URL, { method: 'POST', body: new URLSearchParams(parameters) })
    } catch {
      throw new SyncError('offline')
    }
    // Dropbox refuse le code ou le renouvellement (révoqué, expiré, déjà utilisé) : il faut repartir de zéro.
    if (response.status === 400 || response.status === 401) throw new SyncError('unauthorized')
    if (!response.ok) throw new SyncError('unavailable')
    const grant = grantSchema.safeParse(await response.json().catch(() => null))
    if (!grant.success) throw new SyncError('unavailable')
    return grant.data
  }

  async function renew(tokens: DropboxTokens): Promise<string> {
    try {
      const grant = await token({ grant_type: 'refresh_token', refresh_token: tokens.refreshToken, client_id: appKey })
      store.save({ accessToken: grant.access_token, refreshToken: tokens.refreshToken, expiresAt: now() + grant.expires_in * 1000 })
      return grant.access_token
    } catch (error) {
      if (error instanceof SyncError && error.failure === 'unauthorized') store.clear()
      throw error
    }
  }

  return {
    connected: () => store.load() !== null,

    async begin() {
      const state = randomToken()
      const verifier = randomToken()
      pending.setItem(PENDING_KEY, JSON.stringify({ state, verifier }))
      return authorizeUrl({ appKey, redirectUri, challenge: await challengeFor(verifier), state })
    },

    async complete(address) {
      const saved = pendingSchema.safeParse(parseJson(pending.getItem(PENDING_KEY)))
      pending.removeItem(PENDING_KEY)
      if (!saved.success) throw new SyncError('unauthorized')
      const redirect = readRedirect(address, saved.data.state)
      if (!redirect.ok) throw new SyncError('unauthorized')
      const grant = await token({
        code: redirect.code,
        grant_type: 'authorization_code',
        code_verifier: saved.data.verifier,
        client_id: appKey,
        redirect_uri: redirectUri,
      })
      if (grant.refresh_token === undefined) throw new SyncError('unavailable')
      store.save({ accessToken: grant.access_token, refreshToken: grant.refresh_token, expiresAt: now() + grant.expires_in * 1000 })
    },

    async accessToken() {
      const tokens = store.load()
      if (!tokens) throw new SyncError('unauthorized')
      if (tokens.expiresAt - RENEW_MARGIN_MS > now()) return tokens.accessToken
      renewing ??= renew(tokens).finally(() => {
        renewing = null
      })
      return renewing
    },

    async disconnect() {
      const tokens = store.load()
      store.clear()
      if (!tokens) return
      // Meilleur effort : si Dropbox ne répond pas, les jetons sont déjà oubliés ici.
      await send(REVOKE_URL, { method: 'POST', headers: { authorization: `Bearer ${tokens.accessToken}` } }).catch(() => undefined)
    },
  }
}
