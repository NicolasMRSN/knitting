/**
 * OAuth 2 avec PKCE (ADR-0005) : une application publique, sans secret. Ce qu'on garde le temps de
 * l'aller-retour (le vérificateur et l'état) est rangé par l'appelant ; ici, seulement le calcul.
 */

const AUTHORIZE = 'https://www.dropbox.com/oauth2/authorize'
const SCOPES = 'files.content.read files.content.write files.metadata.read'
const TOKEN_BYTES = 48

const base64Url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

/** Un jeton aléatoire de 64 caractères (vérificateur PKCE ou état), tiré du générateur sûr du navigateur. */
export function randomToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)))
}

/** Le défi PKCE (méthode S256) : l'empreinte SHA-256 du vérificateur, en base64 pour adresse. */
export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64Url(new Uint8Array(digest))
}

export interface AuthorizeParameters {
  /** La clé de l'application : publique, ce n'est pas un secret. */
  readonly appKey: string
  readonly redirectUri: string
  readonly challenge: string
  readonly state: string
}

export function authorizeUrl({ appKey, redirectUri, challenge, state }: AuthorizeParameters): string {
  const parameters = new URLSearchParams({
    client_id: appKey,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    token_access_type: 'offline',
    redirect_uri: redirectUri,
    state,
    scope: SCOPES,
  })
  return `${AUTHORIZE}?${parameters}`
}

export type RedirectResult =
  | { readonly ok: true; readonly code: string }
  | { readonly ok: false; readonly reason: 'state' | 'denied' | 'no-code' }

/** Lit l'adresse de retour de Dropbox : le code, seulement si l'état est celui qu'on avait envoyé. */
export function readRedirect(address: string, expectedState: string): RedirectResult {
  let parameters: URLSearchParams
  try {
    parameters = new URL(address).searchParams
  } catch {
    return { ok: false, reason: 'no-code' }
  }
  if (parameters.get('state') !== expectedState) return { ok: false, reason: 'state' }
  if (parameters.get('error')) return { ok: false, reason: 'denied' }
  const code = parameters.get('code')
  return code ? { ok: true, code } : { ok: false, reason: 'no-code' }
}
