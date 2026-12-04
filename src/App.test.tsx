import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { PatternSourceError, type PatternSource } from './domain/patternsource'
import { SyncError, type SyncProvider } from './domain/sync'
import type { Dropbox } from './features/dropbox/defaultDropbox'
import type { DropboxAuth } from './features/dropbox/dropboxAuth'
import { fakePdfBytes, fakePdfEngine } from './features/pdf-viewer/fakePdfEngine'
import type { ServiceWorkerState } from './pwa/useServiceWorker'

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('élément attendu')
  return value
}

// Le vrai hook passe par un module virtuel du plugin PWA, absent sous Vitest.
const serviceWorker = vi.hoisted(() => ({ current: undefined as unknown as ServiceWorkerState }))
vi.mock('./pwa/useServiceWorker', () => ({ useServiceWorker: () => serviceWorker.current }))

describe('<App />', () => {
  beforeEach(() => {
    serviceWorker.current = { offlineReady: false, needRefresh: false, update: vi.fn(), dismiss: vi.fn() }
  })

  it('monte le suivi avec un projet prêt à tricoter', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
    expect(screen.queryByText(/nouvelle version/)).not.toBeInTheDocument()
  })

  it('propose la mise à jour quand le service worker en a une, sans toucher au suivi', async () => {
    serviceWorker.current = { ...serviceWorker.current, needRefresh: true }
    render(<App />)
    expect(await screen.findByText(/nouvelle version/)).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
  })

  describe('titre de la page', () => {
    it('porte le nom du projet affiché, puis celui de l’écran regardé', async () => {
      const user = userEvent.setup()
      render(<App />)
      await screen.findByRole('heading', { name: /Rang 1/ })
      await vi.waitFor(() => expect(document.title).toBe('Projet de démonstration — Knitting'))
      await user.click(screen.getByRole('button', { name: 'Mes projets' }))
      await screen.findByRole('heading', { name: 'Mes projets' })
      expect(document.title).toBe('Mes projets — Knitting')
      await user.click(screen.getByRole('button', { name: 'Nouveau projet' }))
      await screen.findByRole('region', { name: 'Nouveau projet' })
      expect(document.title).toBe('Nouveau projet — Knitting')
    })

    it('suit le renommage du projet', async () => {
      const user = userEvent.setup()
      render(<App />)
      await screen.findByRole('heading', { name: /Rang 1/ })
      await user.click(screen.getByRole('button', { name: 'Modifier le projet' }))
      await user.clear(screen.getByLabelText('Nom du projet'))
      await user.type(screen.getByLabelText('Nom du projet'), 'Bonnet')
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
      await vi.waitFor(() => expect(document.title).toBe('Bonnet — Knitting'))
    })
  })

  describe('projets', () => {
    it('ouvre la liste des projets depuis le suivi, et y revient avec « Fermer »', async () => {
      const user = userEvent.setup()
      render(<App />)
      await screen.findByRole('heading', { name: /Rang 1/ })
      await user.click(screen.getByRole('button', { name: 'Mes projets' }))
      expect(await screen.findByRole('heading', { name: 'Mes projets' })).toBeInTheDocument()
      expect(await screen.findByText('Ouvert')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Fermer' }))
      expect(await screen.findByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
    })

    it('garde le suivi tel quel pendant qu’on regarde la liste : rien n’est perdu au retour', async () => {
      const user = userEvent.setup()
      render(<App />)
      await screen.findByRole('heading', { name: /Rang 1/ })
      await user.click(screen.getByRole('button', { name: '＋ Compteur' }))
      await user.type(screen.getByRole('textbox', { name: 'Nom' }), 'Torsades')
      await user.click(screen.getByRole('button', { name: 'Mes projets' }))
      await screen.findByRole('heading', { name: 'Mes projets' })
      await user.click(screen.getByRole('button', { name: 'Fermer' }))
      expect(await screen.findByRole('textbox', { name: 'Nom' })).toHaveValue('Torsades')
    })

    it('remet le focus sur « Mes projets » en revenant au suivi', async () => {
      const user = userEvent.setup()
      render(<App />)
      await screen.findByRole('heading', { name: /Rang 1/ })
      await user.click(screen.getByRole('button', { name: 'Mes projets' }))
      await user.click(await screen.findByRole('button', { name: 'Fermer' }))
      expect(await screen.findByRole('button', { name: 'Mes projets' })).toHaveFocus()
    })

    it('crée un patron écrit, le suit sans grille, puis retrouve l’autre projet dans la liste', async () => {
      const user = userEvent.setup()
      render(<App />)
      await screen.findByRole('heading', { name: /Rang 1/ })
      await user.click(screen.getByRole('button', { name: 'Mes projets' }))
      await user.click(await screen.findByRole('button', { name: 'Nouveau projet' }))
      await user.type(screen.getByLabelText('Nom du projet'), 'Pull Skratstillet')
      await user.type(screen.getByLabelText('Nom de la section 1'), 'Corps')
      await user.type(screen.getByLabelText('Rangs de la section 1'), '30')
      await user.click(screen.getByRole('button', { name: 'Créer le projet' }))

      const heading = await screen.findByRole('heading', { name: /Rang 1/ })
      expect(heading).toHaveTextContent('/ 30')
      expect(screen.queryByRole('slider', { name: 'Colonne en cours' })).not.toBeInTheDocument()
      expect(screen.getByText('Corps')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Mes projets' }))
      const items = await screen.findAllByRole('listitem')
      expect(items).toHaveLength(2)
      expect(within(must(items[0])).getByRole('heading', { name: 'Pull Skratstillet' })).toBeInTheDocument()
      expect(within(must(items[0])).getByText('Ouvert')).toBeInTheDocument()
      await user.click(within(must(items[1])).getByRole('button', { name: /^Ouvrir/ }))
      expect(await screen.findByRole('slider', { name: 'Colonne en cours' })).toBeInTheDocument()
    })

    it('abandonne la création sans rien enregistrer', async () => {
      const user = userEvent.setup()
      render(<App />)
      await screen.findByRole('heading', { name: /Rang 1/ })
      await user.click(screen.getByRole('button', { name: 'Mes projets' }))
      await user.click(await screen.findByRole('button', { name: 'Nouveau projet' }))
      await user.click(screen.getByRole('button', { name: 'Fermer' }))
      expect(await screen.findByRole('heading', { name: 'Mes projets' })).toBeInTheDocument()
      expect(await screen.findAllByRole('listitem')).toHaveLength(1)
    })
  })

  describe('Ravelry et Dropbox', () => {
    const fakeAuth = (complete: DropboxAuth['complete'] = async () => undefined): DropboxAuth => ({
      connected: () => true,
      begin: async () => 'https://www.dropbox.com/oauth2/authorize',
      complete,
      accessToken: async () => 'jeton',
      disconnect: async () => undefined,
    })
    const dropboxWith = (provider: Partial<SyncProvider> = {}, auth = fakeAuth()): Dropbox => ({
      auth,
      provider: { list: async () => [], upload: async () => undefined, download: async () => new ArrayBuffer(0), ...provider },
    })
    const pullover = { id: 1, name: 'Skratstillet Pullover', designer: 'Woolfolk', photoUrl: null, free: false, url: 'https://www.ravelry.com/patterns/library/1' }
    const details = { ...pullover, craft: null, yarnWeight: null, difficulty: null, gauge: null, needles: [] }
    const ravelrySource: PatternSource = {
      search: async () => ({
        patterns: [pullover],
        page: 1,
        pageCount: 1,
        total: 1,
      }),
      get: async () => {
        throw new PatternSourceError('offline')
      },
    }

    afterEach(() => window.history.replaceState(null, '', '/'))

    async function openProjects(user: ReturnType<typeof userEvent.setup>) {
      await screen.findByRole('heading', { name: /Rang 1/ })
      await user.click(screen.getByRole('button', { name: 'Mes projets' }))
      await screen.findByRole('heading', { name: 'Mes projets' })
    }

    it('ne propose ni Ravelry ni Dropbox tant que rien n’est configuré', async () => {
      const user = userEvent.setup()
      render(<App />)
      await openProjects(user)
      expect(screen.queryByRole('button', { name: /Ravelry|Dropbox/ })).not.toBeInTheDocument()
    })

    it('cherche un patron sur Ravelry, puis ouvre la création avec son nom, et revient à la liste', async () => {
      const user = userEvent.setup()
      render(<App ravelry={{ ...ravelrySource, get: async () => details }} dropbox={null} />)
      await openProjects(user)
      await user.click(screen.getByRole('button', { name: 'Trouver un patron sur Ravelry' }))
      expect(document.title).toBe('Ravelry — Knitting')
      await user.type(screen.getByRole('searchbox', { name: 'Rechercher un patron' }), 'pull')
      await user.click(screen.getByRole('button', { name: 'Rechercher' }))
      await user.click(await screen.findByRole('button', { name: /Skratstillet Pullover/ }))
      await user.click(await screen.findByRole('button', { name: 'Créer un projet avec ce nom' }))
      expect(await screen.findByLabelText('Nom du projet')).toHaveValue('Skratstillet Pullover')
      await user.click(screen.getByRole('button', { name: 'Fermer' }))
      expect(await screen.findByRole('heading', { name: 'Mes projets' })).toBeInTheDocument()
    })

    it('repart d’un nom vide quand on crée un projet à la main après être passé par Ravelry', async () => {
      const user = userEvent.setup()
      render(<App ravelry={{ ...ravelrySource, get: async () => details }} dropbox={null} />)
      await openProjects(user)
      await user.click(screen.getByRole('button', { name: 'Trouver un patron sur Ravelry' }))
      await user.type(screen.getByRole('searchbox', { name: 'Rechercher un patron' }), 'pull')
      await user.click(screen.getByRole('button', { name: 'Rechercher' }))
      await user.click(await screen.findByRole('button', { name: /Skratstillet Pullover/ }))
      await user.click(await screen.findByRole('button', { name: 'Créer un projet avec ce nom' }))
      await user.click(await screen.findByRole('button', { name: 'Fermer' }))
      await user.click(await screen.findByRole('button', { name: 'Nouveau projet' }))
      expect(await screen.findByLabelText('Nom du projet')).toHaveValue('')
    })

    it('ouvre Dropbox depuis la liste', async () => {
      const user = userEvent.setup()
      render(<App ravelry={null} dropbox={dropboxWith()} />)
      await openProjects(user)
      await user.click(screen.getByRole('button', { name: 'Sauvegarde Dropbox' }))
      expect(await screen.findByRole('heading', { name: 'Dropbox' })).toBeInTheDocument()
      expect(document.title).toBe('Dropbox — Knitting')
    })

    it('finit la connexion au retour de Dropbox, arrive sur son écran avec le résultat, et nettoie l’adresse', async () => {
      window.history.replaceState(null, '', '/?code=abc&state=xyz')
      const complete = vi.fn(async () => undefined)
      render(<App ravelry={null} dropbox={dropboxWith({}, fakeAuth(complete))} />)
      expect(await screen.findByRole('heading', { name: 'Dropbox' })).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Connecté à Dropbox.')
      expect(complete).toHaveBeenCalledOnce()
      expect(window.location.search).toBe('')
    })

    it('dit que la connexion n’a pas abouti quand Dropbox la refuse', async () => {
      window.history.replaceState(null, '', '/?error=access_denied&state=xyz')
      const complete = vi.fn(async () => {
        throw new SyncError('unauthorized')
      })
      render(<App ravelry={null} dropbox={dropboxWith({}, fakeAuth(complete))} />)
      expect(await screen.findByRole('alert')).toHaveTextContent(/connexion à Dropbox n’a pas abouti|connexion à Dropbox n'a pas abouti/)
    })

    it('ajoute un PDF de Dropbox au projet ouvert : il apparaît dans le suivi', async () => {
      const user = userEvent.setup()
      const provider: Partial<SyncProvider> = {
        list: async () => [{ name: 'patron.pdf', size: 3, modifiedAt: Date.UTC(2026, 11, 4, 12) }],
        download: async () => fakePdfBytes(3),
      }
      render(<App ravelry={null} dropbox={dropboxWith(provider)} pdfEngine={fakePdfEngine()} />)
      await openProjects(user)
      await user.click(screen.getByRole('button', { name: 'Sauvegarde Dropbox' }))
      await user.click(await screen.findByRole('button', { name: 'Ajouter patron.pdf au projet' }))
      expect(await screen.findByText('« patron.pdf » ajouté au projet.')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Fermer' }))
      await user.click(await screen.findByRole('button', { name: 'Fermer' }))
      expect(await screen.findByRole('button', { name: 'Page 3' })).toBeInTheDocument()
    })

    it('refuse un PDF illisible de Dropbox sans rien ajouter', async () => {
      const user = userEvent.setup()
      const provider: Partial<SyncProvider> = {
        list: async () => [{ name: 'abime.pdf', size: 3, modifiedAt: 1 }],
        download: async () => fakePdfBytes(0),
      }
      render(<App ravelry={null} dropbox={dropboxWith(provider)} pdfEngine={fakePdfEngine()} />)
      await openProjects(user)
      await user.click(screen.getByRole('button', { name: 'Sauvegarde Dropbox' }))
      await user.click(await screen.findByRole('button', { name: 'Ajouter abime.pdf au projet' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(/pas un PDF lisible/)
    })
  })
})
