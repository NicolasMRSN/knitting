import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_BACKUP_CHARS, BACKUP_TOO_LARGE } from '../../data/backup'
import type { DocumentRepository } from '../../domain/documents'
import type { ProjectRepository } from '../../domain/projects'
import {
  daysSinceBackup,
  listBackups,
  listPdfs,
  needsBackupReminder,
  SyncError,
  type RemoteFile,
  type SyncFailure,
  type SyncProvider,
} from '../../domain/sync'
import { createBackupFile, restoreBackup, type Message, type RestoreResult } from '../backup/backupService'
import { readLastBackup, recordBackup } from '../backup/lastBackup'
import type { DropboxAuth } from './dropboxAuth'

const FAILURES: Record<SyncFailure, { readonly title: string; readonly detail: string }> = {
  unauthorized: {
    title: 'Connexion expirée.',
    detail: 'Reconnectez-vous à Dropbox ; vos données locales ne sont pas touchées.',
  },
  offline: { title: 'Pas de connexion.', detail: 'Dropbox a besoin d’Internet. Vos projets et vos PDF restent utilisables.' },
  'rate-limited': { title: 'Dropbox limite le nombre de requêtes.', detail: 'Réessayez dans une minute.' },
  unavailable: { title: 'Dropbox ne répond pas.', detail: 'Ce n’est pas lié à votre appareil. Réessayez plus tard.' },
  'not-found': { title: 'Dropbox ne répond pas.', detail: 'Ce n’est pas lié à votre appareil. Réessayez plus tard.' },
  'invalid-name': { title: 'Dropbox ne répond pas.', detail: 'Ce n’est pas lié à votre appareil. Réessayez plus tard.' },
}

const CONNECT_FAILED = 'Impossible de lancer la connexion à Dropbox : le navigateur n’a pas pu préparer l’autorisation.'

/** Ce que l'écran annonce : un succès (zone `status`) ou une erreur (zone `alert`), avec ce qu'on peut retenter. */
type Outcome =
  | { readonly kind: 'ok'; readonly text: string }
  | { readonly kind: 'error'; readonly text: string }
  | { readonly kind: 'sync-error'; readonly failure: SyncFailure; readonly retry: 'list' | (() => void) }

const failureOf = (error: unknown): SyncFailure => (error instanceof SyncError ? error.failure : 'unavailable')

const formatDate = (at: number) => new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

function formatSize(bytes: number): string {
  const megabytes = bytes / (1024 * 1024)
  if (megabytes >= 1) return `${megabytes.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('fr-FR')} Ko`
}

function lastBackupLabel(last: number | null, now: number): string {
  if (last === null) return 'jamais'
  const days = daysSinceBackup(last, now)
  if (days === 0) return 'aujourd’hui'
  return days === 1 ? 'hier' : `il y a ${days} jours`
}

interface DropboxScreenProps {
  readonly auth: DropboxAuth
  readonly provider: SyncProvider
  readonly repository: ProjectRepository
  readonly documentRepository: DocumentRepository
  /** Projet qui recevra un PDF choisi dans Dropbox ; absent : on explique au lieu de proposer. */
  readonly currentProjectId: string | undefined
  /** Résultat d'une connexion qui vient de se terminer (retour de Dropbox). */
  readonly notice: Message | null
  /** Ajoute le PDF au projet ouvert ; renvoie un message d'erreur, `null` si tout va bien. */
  readonly onAddPdf: (name: string, data: ArrayBuffer) => Promise<string | null>
  readonly onRestored: (result: RestoreResult) => void
  readonly onClose: () => void
  readonly now?: () => number
  /** Où envoyer la personne pour autoriser l'application chez Dropbox. */
  readonly navigate?: (url: string) => void
}

function FileRow({ file, action }: { readonly file: RemoteFile; readonly action: React.ReactNode }) {
  return (
    <li className="file">
      <div>
        <b>{file.name}</b>
        <br />
        <small>
          {formatDate(file.modifiedAt)} · {formatSize(file.size)}
        </small>
      </div>
      {action}
    </li>
  )
}

/**
 * Dropbox (ADR-0005) : déposer une sauvegarde, la restaurer, choisir un PDF. Rien ici n'est
 * automatique : chaque envoi ou restauration part d'un appui, et restaurer fusionne sans rien supprimer.
 */
export function DropboxScreen({
  auth,
  provider,
  repository,
  documentRepository,
  currentProjectId,
  notice,
  onAddPdf,
  onRestored,
  onClose,
  now = Date.now,
  navigate = (url) => window.location.assign(url),
}: DropboxScreenProps) {
  const [connected, setConnected] = useState(() => auth.connected())
  const [files, setFiles] = useState<readonly RemoteFile[] | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(notice)
  const [busy, setBusy] = useState(false)
  const [lastBackup, setLastBackup] = useState(() => readLastBackup())
  const headingRef = useRef<HTMLHeadingElement>(null)
  // Le bouton qui a ouvert cet écran a disparu : le focus passe au titre, qui est annoncé.
  useEffect(() => headingRef.current?.focus(), [])

  const onListed = useCallback((listed: readonly RemoteFile[]) => {
    setFiles(listed)
    // Une lecture réussie efface l'erreur d'une lecture précédente (« Réessayer »), jamais un succès.
    setOutcome((previous) => (previous?.kind === 'sync-error' ? null : previous))
  }, [])
  const onListFailed = useCallback((error: unknown) => setOutcome({ kind: 'sync-error', failure: failureOf(error), retry: 'list' }), [])
  const refresh = useCallback(() => provider.list().then(onListed, onListFailed), [provider, onListed, onListFailed])

  // Première lecture du dossier dès que le compte est connecté (abandonnée si l'écran se ferme avant la réponse).
  useEffect(() => {
    if (!connected) return
    let cancelled = false
    provider.list().then(
      (listed) => !cancelled && onListed(listed),
      (error: unknown) => !cancelled && onListFailed(error),
    )
    return () => {
      cancelled = true
    }
  }, [connected, provider, onListed, onListFailed])

  /** Une opération à la fois : pendant qu'elle tourne, les boutons sont grisés ; son échec dit pourquoi. */
  async function operate(action: () => Promise<void>, retry: () => void) {
    setBusy(true)
    setOutcome(null)
    try {
      await action()
    } catch (error) {
      setOutcome({ kind: 'sync-error', failure: failureOf(error), retry })
    }
    setBusy(false)
  }

  async function connect() {
    try {
      navigate(await auth.begin())
    } catch {
      setOutcome({ kind: 'error', text: CONNECT_FAILED })
    }
  }

  async function disconnect() {
    await auth.disconnect()
    setConnected(false)
    setFiles(null)
    setOutcome(null)
  }

  const backupNow = () =>
    operate(async () => {
      const at = now()
      const file = await createBackupFile({ repository, documentRepository }, at)
      if (!file.ok) return setOutcome({ kind: 'error', text: file.error })
      await provider.upload(file.filename, new Blob([file.json], { type: 'application/json' }))
      recordBackup(at)
      setLastBackup(at)
      setOutcome({ kind: 'ok', text: `Sauvegarde déposée dans Dropbox (${file.counts}).` })
      await refresh()
    }, () => void backupNow())

  const restore = (file: RemoteFile) =>
    operate(async () => {
      if (file.size > MAX_BACKUP_CHARS) return setOutcome({ kind: 'error', text: BACKUP_TOO_LARGE })
      const text = new TextDecoder().decode(await provider.download(file.name))
      const result = await restoreBackup(text, { repository, documentRepository })
      setOutcome(result.message)
      if (result.imported || result.attachmentsChanged) onRestored(result)
    }, () => void restore(file))

  const addPdf = (file: RemoteFile) =>
    operate(async () => {
      const error = await onAddPdf(file.name, await provider.download(file.name))
      setOutcome(error ? { kind: 'error', text: error } : { kind: 'ok', text: `« ${file.name} » ajouté au projet.` })
    }, () => void addPdf(file))

  const at = now()
  const backups = files ? listBackups(files) : []
  const pdfs = files ? listPdfs(files) : []

  return (
    <section className="projects" aria-label="Dropbox">
      <header className="screen-head">
        <h1 ref={headingRef} tabIndex={-1}>
          Dropbox
        </h1>
        <button type="button" className="mode-button" aria-label="Fermer" onClick={onClose}>
          ✕
        </button>
      </header>

      <p role="status" className={outcome?.kind === 'ok' ? 'banner info' : 'visually-hidden'}>
        {outcome?.kind === 'ok' ? outcome.text : ''}
      </p>
      {outcome?.kind === 'error' && (
        <p role="alert" className="save-error">
          {outcome.text}
        </p>
      )}
      {outcome?.kind === 'sync-error' && (
        <div role="alert" className={`banner ${outcome.failure === 'rate-limited' ? 'warn' : 'err'}`}>
          <b>{FAILURES[outcome.failure].title}</b> {FAILURES[outcome.failure].detail}
          {outcome.failure === 'unauthorized' ? (
            <>
              <br />
              <button type="button" onClick={() => void connect()}>
                Se reconnecter
              </button>
            </>
          ) : (
            outcome.failure !== 'rate-limited' && (
              <>
                <br />
                <button type="button" onClick={outcome.retry === 'list' ? () => void refresh() : outcome.retry}>
                  Réessayer
                </button>
              </>
            )
          )}
        </div>
      )}

      {!connected && (
        <>
          <div className="banner info">
            Dropbox ne sert qu’à <b>déposer vos sauvegardes</b> et à <b>choisir un PDF</b>. L’application n’a accès qu’à son propre
            dossier, pas au reste de votre Dropbox.
          </div>
          <button type="button" className="primary-button" onClick={() => void connect()}>
            Se connecter à Dropbox
          </button>
          <p className="screen-note">
            Un onglet Dropbox s’ouvre pour vous connecter, puis vous revenez ici. L’application ne voit jamais votre mot de passe.
          </p>
        </>
      )}

      {connected && (
        <>
          <div className="card">
            <h2>Compte connecté</h2>
            <small>Dernière sauvegarde : {lastBackupLabel(lastBackup, at)}</small>
            <button type="button" className="primary-button" disabled={busy} onClick={() => void backupNow()}>
              Sauvegarder maintenant
            </button>
          </div>
          {needsBackupReminder(lastBackup, at) && (
            <div className="banner warn">
              {lastBackup === null
                ? 'Aucune sauvegarde n’a encore été faite sur cet appareil.'
                : `Votre dernière sauvegarde date de ${daysSinceBackup(lastBackup, at)} jours.`}{' '}
              Safari peut purger les données d’une application web : sauvegardez régulièrement.
            </div>
          )}

          <h2>Mes sauvegardes</h2>
          {files !== null && backups.length === 0 && <p className="screen-note">Aucune sauvegarde dans Dropbox pour l’instant.</p>}
          <ul className="project-list">
            {backups.map((file) => (
              <FileRow
                key={file.name}
                file={file}
                action={
                  <button type="button" aria-label={`Restaurer ${file.name}`} disabled={busy} onClick={() => void restore(file)}>
                    Restaurer
                  </button>
                }
              />
            ))}
          </ul>
          {backups.length > 0 && (
            <p className="screen-note">Restaurer ne supprime rien : les projets de la sauvegarde sont fusionnés avec les vôtres, le plus récent gagne.</p>
          )}

          <h2>Choisir un PDF</h2>
          {files !== null && pdfs.length === 0 && <p className="screen-note">Aucun PDF dans Dropbox pour l’instant.</p>}
          {pdfs.length > 0 && !currentProjectId && <p className="screen-note">Créez ou ouvrez un projet pour y ajouter un PDF.</p>}
          <ul className="project-list">
            {pdfs.map((file) => (
              <FileRow
                key={file.name}
                file={file}
                action={
                  currentProjectId ? (
                    <button type="button" aria-label={`Ajouter ${file.name} au projet`} disabled={busy} onClick={() => void addPdf(file)}>
                      Ajouter au projet
                    </button>
                  ) : null
                }
              />
            ))}
          </ul>

          <button type="button" className="danger" onClick={() => void disconnect()}>
            Se déconnecter de Dropbox
          </button>
        </>
      )}
    </section>
  )
}
