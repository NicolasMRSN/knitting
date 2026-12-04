import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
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
})
