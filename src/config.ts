/**
 * Ce que le déploiement active (ADR-0004, ADR-0005). Rien n'est secret ici : tout ce qui est préfixé
 * `VITE_` finit dans le bundle. L'adresse du proxy et la clé d'une application Dropbox « publique »
 * (PKCE, sans secret) sont faites pour être connues ; les identifiants Ravelry, eux, restent au proxy.
 */
export interface AppConfig {
  /** Où tourne le proxy Ravelry ; `''` : le même domaine ; `null` : Ravelry n'est pas proposé. */
  readonly ravelryProxyUrl: string | null
  /** La clé de l'application Dropbox ; `null` : Dropbox n'est pas proposé. */
  readonly dropboxAppKey: string | null
}

type Env = Readonly<Record<string, string | undefined>>

function proxyUrl(value: string | undefined): string | null {
  const url = value?.trim()
  if (!url) return null
  // Jamais d'http en clair vers un autre poste : les requêtes partent depuis l'appareil de l'utilisatrice.
  const allowed = url.startsWith('https://') || url.startsWith('http://localhost') || (url.startsWith('/') && !url.startsWith('//'))
  return allowed ? url.replace(/\/+$/, '') : null
}

function appKey(value: string | undefined): string | null {
  const key = value?.trim()
  return key && /^[A-Za-z0-9_-]+$/.test(key) ? key : null
}

export function readConfig(env: Env): AppConfig {
  return { ravelryProxyUrl: proxyUrl(env['VITE_RAVELRY_PROXY_URL']), dropboxAppKey: appKey(env['VITE_DROPBOX_APP_KEY']) }
}

export const appConfig: AppConfig = readConfig(import.meta.env as Env)
