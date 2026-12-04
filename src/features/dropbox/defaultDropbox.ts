import type { SyncProvider } from '../../domain/sync'
import { createDropboxAuth, storageTokenStore, type DropboxAuth } from './dropboxAuth'
import { createDropboxProvider } from './dropboxProvider'

export interface Dropbox {
  readonly auth: DropboxAuth
  readonly provider: SyncProvider
}

/**
 * Dropbox tel que l'application l'utilise : jetons gardés sur l'appareil (jamais dans la sauvegarde),
 * retour d'autorisation sur la page d'accueil de l'application. `null` quand aucune clé n'est configurée :
 * Dropbox n'est alors tout simplement pas proposé.
 */
export function createDefaultDropbox(appKey: string | null): Dropbox | null {
  if (!appKey) return null
  const auth = createDropboxAuth({
    appKey,
    redirectUri: `${window.location.origin}${import.meta.env.BASE_URL}`,
    store: storageTokenStore(localStorage),
    pending: sessionStorage,
  })
  return { auth, provider: createDropboxProvider({ token: () => auth.accessToken() }) }
}
