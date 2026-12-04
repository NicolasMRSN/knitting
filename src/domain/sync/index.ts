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

const BACKUP_PREFIX = 'knitting-sauvegarde-'
const DAY_MS = 24 * 60 * 60 * 1000
/** Au-delà, on rappelle de sauvegarder : Safari peut purger les données d'une PWA (ADR-0002). */
export const BACKUP_REMINDER_DAYS = 14

/** La sauvegarde du jour (UTC) : la refaire le même jour remplace la précédente. */
export function backupFileName(now: number): string {
  return `${BACKUP_PREFIX}${new Date(now).toISOString().slice(0, 10)}.json`
}

export const isBackupName = (name: string): boolean => name.startsWith(BACKUP_PREFIX) && name.endsWith('.json')

export const isPdfName = (name: string): boolean => name.length > '.pdf'.length && name.toLowerCase().endsWith('.pdf')

/** Les sauvegardes du dossier, la plus récente d'abord. */
export function listBackups(files: readonly RemoteFile[]): readonly RemoteFile[] {
  return files.filter((file) => isBackupName(file.name)).sort((a, b) => b.modifiedAt - a.modifiedAt)
}

/** Les PDF du dossier, par nom. */
export function listPdfs(files: readonly RemoteFile[]): readonly RemoteFile[] {
  return files.filter((file) => isPdfName(file.name)).sort((a, b) => a.name.localeCompare(b.name))
}

/** Jours entiers écoulés ; jamais négatif si l'horloge de l'appareil a reculé. */
export const daysSinceBackup = (lastBackupAt: number, now: number): number => Math.max(0, Math.floor((now - lastBackupAt) / DAY_MS))

/** `null` : aucune sauvegarde faite sur cet appareil. */
export const needsBackupReminder = (lastBackupAt: number | null, now: number): boolean =>
  lastBackupAt === null || daysSinceBackup(lastBackupAt, now) >= BACKUP_REMINDER_DAYS
