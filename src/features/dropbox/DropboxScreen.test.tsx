import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_BACKUP_CHARS } from '../../data/backup'
import { MemoryDocumentRepository } from '../../data/memoryDocumentRepository'
import { MemoryProjectRepository } from '../../data/memoryProjectRepository'
import { createProject } from '../../domain/projects'
import { SyncError, type RemoteFile, type SyncFailure, type SyncProvider } from '../../domain/sync'
import { createBackupFile, type Message } from '../backup/backupService'
import { readLastBackup, recordBackup } from '../backup/lastBackup'
import type { DropboxAuth } from './dropboxAuth'
import { DropboxScreen } from './DropboxScreen'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 4, 12)
const BACKUP_NAME = 'knitting-sauvegarde-2026-12-04.json'

const project = (id: string, name: string) => createProject({ id, name, totalRows: 40, totalStitches: 30, now: 1 })

class FakeRemote implements SyncProvider {
  readonly files = new Map<string, { text: string; modifiedAt: number }>()
  listError: SyncError | null = null
  uploadError: SyncError | null = null
  readonly download = vi.fn(async (name: string): Promise<ArrayBuffer> => {
    const file = this.files.get(name)
    if (!file) throw new SyncError('not-found')
    return new TextEncoder().encode(file.text).buffer as ArrayBuffer
  })

  put(name: string, text: string, modifiedAt: number) {
    this.files.set(name, { text, modifiedAt })
  }

  async list(): Promise<readonly RemoteFile[]> {
    if (this.listError) throw this.listError
    return [...this.files].map(([name, file]) => ({ name, size: file.text.length, modifiedAt: file.modifiedAt }))
  }

  async upload(name: string, content: Blob): Promise<void> {
    if (this.uploadError) throw this.uploadError
    this.files.set(name, { text: await content.text(), modifiedAt: NOW })
  }
}

function fakeAuth(connected: boolean): DropboxAuth & { begin: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> } {
  let isConnected = connected
  return {
    connected: () => isConnected,
    begin: vi.fn(async () => 'https://www.dropbox.com/oauth2/authorize?x=1'),
    complete: vi.fn(async () => undefined),
    accessToken: vi.fn(async () => 'token'),
    disconnect: vi.fn(async () => void (isConnected = false)),
  }
}

interface Options {
  readonly connected?: boolean
  readonly currentProjectId?: string | undefined
  readonly notice?: Message | null
  readonly remote?: FakeRemote
}

function setup(options: Options = {}) {
  const { connected = true, notice = null, remote = new FakeRemote() } = options
  // Une clé présente mais indéfinie veut dire « aucun projet ouvert » : pas la valeur par défaut.
  const currentProjectId = 'currentProjectId' in options ? options.currentProjectId : 'p1'
  const auth = fakeAuth(connected)
  const repository = new MemoryProjectRepository()
  const documentRepository = new MemoryDocumentRepository()
  const onClose = vi.fn()
  const onRestored = vi.fn()
  const onAddPdf = vi.fn<(name: string, data: ArrayBuffer) => Promise<string | null>>(async () => null)
  const navigate = vi.fn()
  const user = userEvent.setup()
  render(
    <DropboxScreen
      auth={auth}
      provider={remote}
      repository={repository}
      documentRepository={documentRepository}
      currentProjectId={currentProjectId}
      notice={notice}
      now={() => NOW}
      navigate={navigate}
      onAddPdf={onAddPdf}
      onRestored={onRestored}
      onClose={onClose}
    />,
  )
  return { auth, remote, repository, documentRepository, onClose, onRestored, onAddPdf, navigate, user }
}

describe('DropboxScreen — connexion', () => {
  beforeEach(() => localStorage.clear())

  it('donne le focus au titre, explique ce que Dropbox ne fait que faire, et propose de se connecter', () => {
    setup({ connected: false })
    expect(screen.getByRole('heading', { name: 'Dropbox' })).toHaveFocus()
    expect(screen.getByText(/ne sert qu’à/)).toBeInTheDocument()
    expect(screen.getByText(/ne voit jamais votre mot de passe/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sauvegarder maintenant' })).not.toBeInTheDocument()
  })

  it('envoie vers Dropbox avec l’adresse préparée par l’authentification', async () => {
    const { user, auth, navigate } = setup({ connected: false })
    await user.click(screen.getByRole('button', { name: 'Se connecter à Dropbox' }))
    expect(auth.begin).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('https://www.dropbox.com/oauth2/authorize?x=1'))
  })

  it('dit quand la connexion n’a pas pu démarrer', async () => {
    const { user, auth, navigate } = setup({ connected: false })
    auth.begin.mockRejectedValueOnce(new Error('crypto indisponible'))
    await user.click(screen.getByRole('button', { name: 'Se connecter à Dropbox' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Impossible de lancer la connexion/)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('montre le résultat d’une connexion qui vient de se terminer', () => {
    setup({ notice: { kind: 'ok', text: 'Connecté à Dropbox.' } })
    expect(screen.getByRole('status')).toHaveTextContent('Connecté à Dropbox.')
  })

  it('montre l’échec d’une connexion refusée', () => {
    setup({ connected: false, notice: { kind: 'error', text: 'La connexion à Dropbox a échoué.' } })
    expect(screen.getByRole('alert')).toHaveTextContent('La connexion à Dropbox a échoué.')
  })

  it('se déconnecte et revient à l’écran de connexion, sans toucher aux données locales', async () => {
    const { user, auth } = setup()
    await user.click(await screen.findByRole('button', { name: 'Se déconnecter de Dropbox' }))
    expect(auth.disconnect).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('button', { name: 'Se connecter à Dropbox' })).toBeInTheDocument()
  })

  it('ferme l’écran', async () => {
    const { user, onClose } = setup()
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('DropboxScreen — contenu du dossier', () => {
  beforeEach(() => localStorage.clear())

  it('liste les sauvegardes, la plus récente d’abord, et les PDF, sans le reste', async () => {
    const remote = new FakeRemote()
    remote.put('knitting-sauvegarde-2026-11-20.json', '{}', NOW - 14 * DAY)
    remote.put(BACKUP_NAME, '{}', NOW)
    remote.put('Woolfolk.pdf', '%PDF', NOW - DAY)
    remote.put('notes.txt', 'x', NOW)
    setup({ remote })
    const backups = await screen.findAllByRole('button', { name: /^Restaurer / })
    expect(backups.map((button) => button.getAttribute('aria-label'))).toEqual([`Restaurer ${BACKUP_NAME}`, 'Restaurer knitting-sauvegarde-2026-11-20.json'])
    expect(screen.getByRole('button', { name: 'Ajouter Woolfolk.pdf au projet' })).toBeInTheDocument()
    expect(screen.queryByText('notes.txt')).not.toBeInTheDocument()
  })

  it('dit quand il n’y a encore rien dans le dossier', async () => {
    setup()
    expect(await screen.findByText(/Aucune sauvegarde dans Dropbox/)).toBeInTheDocument()
    expect(screen.getByText(/Aucun PDF dans Dropbox/)).toBeInTheDocument()
  })

  it('sans projet ouvert, explique comment ajouter un PDF plutôt que de proposer un bouton inutile', async () => {
    const remote = new FakeRemote()
    remote.put('Woolfolk.pdf', '%PDF', NOW)
    setup({ remote, currentProjectId: undefined })
    expect(await screen.findByText(/Créez ou ouvrez un projet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ajouter Woolfolk.pdf/ })).not.toBeInTheDocument()
  })

  it.each<[SyncFailure, RegExp]>([
    ['offline', /Pas de connexion/],
    ['rate-limited', /Dropbox limite/],
    ['unavailable', /Dropbox ne répond pas/],
    ['not-found', /Dropbox ne répond pas/],
  ])('affiche le bon message quand la lecture du dossier échoue (%s)', async (failure, message) => {
    const remote = new FakeRemote()
    remote.listError = new SyncError(failure)
    setup({ remote })
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('propose « Réessayer » hors ligne, qui relit le dossier', async () => {
    const remote = new FakeRemote()
    remote.put(BACKUP_NAME, '{}', NOW)
    remote.listError = new SyncError('offline')
    const { user } = setup({ remote })
    await screen.findByRole('alert')
    remote.listError = null
    await user.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('button', { name: `Restaurer ${BACKUP_NAME}` })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('dit que la connexion a expiré et propose de se reconnecter, sans toucher aux données locales', async () => {
    const remote = new FakeRemote()
    remote.listError = new SyncError('unauthorized')
    const { user, auth, navigate } = setup({ remote })
    expect(await screen.findByRole('alert')).toHaveTextContent(/Connexion expirée/)
    await user.click(screen.getByRole('button', { name: 'Se reconnecter' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1))
    expect(auth.begin).toHaveBeenCalledTimes(1)
  })
})

describe('DropboxScreen — sauvegarde', () => {
  beforeEach(() => localStorage.clear())

  it('dit depuis quand on n’a pas sauvegardé, et ne rappelle rien tant que c’est récent', async () => {
    recordBackup(NOW - 3 * DAY)
    setup()
    expect(await screen.findByText('Dernière sauvegarde : il y a 3 jours')).toBeInTheDocument()
    expect(screen.queryByText(/date de/)).not.toBeInTheDocument()
  })

  it.each([
    [0, 'Dernière sauvegarde : aujourd’hui'],
    [1, 'Dernière sauvegarde : hier'],
  ])('écrit « %s jour » en toutes lettres', async (days, text) => {
    recordBackup(NOW - days * DAY)
    setup()
    expect(await screen.findByText(text)).toBeInTheDocument()
  })

  it('rappelle de sauvegarder après 14 jours', async () => {
    recordBackup(NOW - 14 * DAY)
    setup()
    expect(await screen.findByText(/Votre dernière sauvegarde date de 14 jours/)).toBeInTheDocument()
  })

  it('rappelle aussi quand rien n’a jamais été sauvegardé', async () => {
    setup()
    expect(await screen.findByText(/Aucune sauvegarde n’a encore été faite/)).toBeInTheDocument()
  })

  it('dépose la sauvegarde du jour dans Dropbox, retient la date, et relit le dossier', async () => {
    const { user, remote, repository } = setup()
    await repository.save(project('p1', 'Pull du soir'))
    await user.click(await screen.findByRole('button', { name: 'Sauvegarder maintenant' }))
    expect(await screen.findByRole('status')).toHaveTextContent(/Sauvegarde déposée dans Dropbox \(1 projet\)/)
    const sent = remote.files.get(BACKUP_NAME)
    expect(sent?.text).toContain('Pull du soir')
    expect(readLastBackup()).toBe(NOW)
    expect(await screen.findByRole('button', { name: `Restaurer ${BACKUP_NAME}` })).toBeInTheDocument()
    expect(screen.getByText('Dernière sauvegarde : aujourd’hui')).toBeInTheDocument()
  })

  it('ne retient pas de date quand l’envoi échoue, et dit pourquoi', async () => {
    const remote = new FakeRemote()
    const { user } = setup({ remote })
    await screen.findByRole('button', { name: 'Sauvegarder maintenant' })
    remote.uploadError = new SyncError('offline')
    await user.click(screen.getByRole('button', { name: 'Sauvegarder maintenant' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Pas de connexion/)
    expect(readLastBackup()).toBeNull()
  })

  it('traite une erreur inattendue comme un Dropbox qui ne répond pas', async () => {
    const remote = new FakeRemote()
    const { user } = setup({ remote })
    await screen.findByRole('button', { name: 'Sauvegarder maintenant' })
    remote.upload = async () => {
      throw new Error('boum')
    }
    await user.click(screen.getByRole('button', { name: 'Sauvegarder maintenant' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Dropbox ne répond pas/)
  })

  it('ne dépose rien quand la lecture du stockage échoue, et le dit', async () => {
    const { user, remote, repository, documentRepository } = setup()
    await repository.save(project('p1', 'Pull du soir'))
    await screen.findByRole('button', { name: 'Sauvegarder maintenant' })
    vi.spyOn(documentRepository, 'listByProject').mockRejectedValue(new Error('illisible'))
    await user.click(screen.getByRole('button', { name: 'Sauvegarder maintenant' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/lecture du stockage impossible/)
    expect(remote.files.size).toBe(0)
  })
})

describe('DropboxScreen — restauration', () => {
  beforeEach(() => localStorage.clear())

  /** Une vraie sauvegarde, faite par la même fonction que « Sauvegarder maintenant ». */
  async function remoteWithBackup() {
    const origin = new MemoryProjectRepository()
    await origin.save(project('p9', 'Pull restauré'))
    const made = await createBackupFile({ repository: origin, documentRepository: new MemoryDocumentRepository() }, NOW)
    if (!made.ok) throw new Error('sauvegarde de test')
    const remote = new FakeRemote()
    remote.put(made.filename, made.json, NOW)
    return { remote, name: made.filename }
  }

  it('fusionne la sauvegarde avec les projets de l’appareil et prévient l’appelant', async () => {
    const { remote, name } = await remoteWithBackup()
    const { user, repository, onRestored } = setup({ remote })
    await user.click(await screen.findByRole('button', { name: `Restaurer ${name}` }))
    expect(await screen.findByRole('status')).toHaveTextContent('Sauvegarde importée : 1 projet ajouté.')
    expect((await repository.list()).map((p) => p.name)).toEqual(['Pull restauré'])
    expect(onRestored).toHaveBeenCalledWith(expect.objectContaining({ imported: expect.objectContaining({ id: 'p9' }), attachmentsChanged: false }))
  })

  it('refuse un fichier trop gros sans même le télécharger', async () => {
    const remote = new FakeRemote()
    remote.put(BACKUP_NAME, 'x'.repeat(10), NOW)
    vi.spyOn(remote, 'list').mockResolvedValue([{ name: BACKUP_NAME, size: MAX_BACKUP_CHARS + 1, modifiedAt: NOW }])
    const { user } = setup({ remote })
    await user.click(await screen.findByRole('button', { name: `Restaurer ${BACKUP_NAME}` }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/trop volumineux/)
    expect(remote.download).not.toHaveBeenCalled()
  })

  it('dit quand le fichier n’est pas une sauvegarde, sans rien changer', async () => {
    const remote = new FakeRemote()
    remote.put(BACKUP_NAME, 'ceci n’est pas du JSON', NOW)
    const { user, repository, onRestored } = setup({ remote })
    await user.click(await screen.findByRole('button', { name: `Restaurer ${BACKUP_NAME}` }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(await repository.list()).toEqual([])
    expect(onRestored).not.toHaveBeenCalled()
  })

  it('dit quand le téléchargement échoue', async () => {
    const { remote, name } = await remoteWithBackup()
    const { user } = setup({ remote })
    await screen.findByRole('button', { name: `Restaurer ${name}` })
    remote.download.mockRejectedValueOnce(new SyncError('offline'))
    await user.click(screen.getByRole('button', { name: `Restaurer ${name}` }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Pas de connexion/)
  })
})

describe('DropboxScreen — PDF', () => {
  beforeEach(() => localStorage.clear())

  function remoteWithPdf() {
    const remote = new FakeRemote()
    remote.put('patron.pdf', '%PDF-1.4', NOW)
    return remote
  }

  it('télécharge le PDF et le donne au projet ouvert', async () => {
    const { user, onAddPdf } = setup({ remote: remoteWithPdf() })
    await user.click(await screen.findByRole('button', { name: 'Ajouter patron.pdf au projet' }))
    expect(await screen.findByRole('status')).toHaveTextContent('« patron.pdf » ajouté au projet.')
    const [name, data] = onAddPdf.mock.calls[0] ?? []
    expect(name).toBe('patron.pdf')
    expect(data?.byteLength).toBe('%PDF-1.4'.length)
  })

  it('montre le message d’erreur quand le projet refuse le PDF', async () => {
    const { user, onAddPdf } = setup({ remote: remoteWithPdf() })
    onAddPdf.mockResolvedValueOnce('Ce fichier n’est pas un PDF lisible.')
    await user.click(await screen.findByRole('button', { name: 'Ajouter patron.pdf au projet' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ce fichier n’est pas un PDF lisible.')
  })

  it('dit quand le téléchargement du PDF échoue', async () => {
    const remote = remoteWithPdf()
    const { user, onAddPdf } = setup({ remote })
    await screen.findByRole('button', { name: 'Ajouter patron.pdf au projet' })
    remote.download.mockRejectedValueOnce(new SyncError('rate-limited'))
    await user.click(screen.getByRole('button', { name: 'Ajouter patron.pdf au projet' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Dropbox limite/)
    expect(onAddPdf).not.toHaveBeenCalled()
  })

  it('montre la taille et la date de chaque fichier', async () => {
    const remote = new FakeRemote()
    remote.put('gros.pdf', 'x'.repeat(2_500_000), Date.UTC(2026, 10, 20, 12))
    setup({ remote })
    const row = (await screen.findByRole('button', { name: 'Ajouter gros.pdf au projet' })).closest('li')
    expect(row).not.toBeNull()
    expect(within(row as HTMLElement).getByText(/2,4 Mo/)).toBeInTheDocument()
    expect(within(row as HTMLElement).getByText(/20 nov\. 2026/)).toBeInTheDocument()
  })
})
