/**
 * Un endroit où déposer et reprendre des fichiers (Dropbox aujourd'hui ; un dossier local, plus tard) :
 * ce que l'application attend, sans rien savoir de son API (ADR-0005). Aucun accès réseau ici.
 */

export interface RemoteFile {
  readonly name: string
  readonly size: number
  /** Dernière modification chez le fournisseur, en millisecondes. */
  readonly modifiedAt: number
}

export interface SyncProvider {
  list(): Promise<readonly RemoteFile[]>
  /** Écrit (ou remplace) le fichier `name`, à la racine du dossier de l'application. */
  upload(name: string, content: Blob): Promise<void>
  download(name: string): Promise<ArrayBuffer>
}

/** Pourquoi le fournisseur n'a pas répondu : de quoi choisir le message et la suite, sans détail technique. */
export type SyncFailure = 'unauthorized' | 'not-found' | 'rate-limited' | 'offline' | 'unavailable' | 'invalid-name'

export class SyncError extends Error {
  readonly failure: SyncFailure

  constructor(failure: SyncFailure) {
    super(failure)
    this.name = 'SyncError'
    this.failure = failure
  }
}

const MAX_NAME_LENGTH = 200

/** Un nom de fichier simple : pas de dossier, pas de remontée, pas de caractère de contrôle. */
export function checkRemoteName(name: string): string {
  const hasForbidden = [...name].some((character) => character === '/' || character === '\\' || character.charCodeAt(0) < 32)
  if (name === '' || name === '.' || name === '..' || name.length > MAX_NAME_LENGTH || hasForbidden) {
    throw new SyncError('invalid-name')
  }
  return name
}
