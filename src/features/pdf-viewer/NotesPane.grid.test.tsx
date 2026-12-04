import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Clip, PatternDocument } from '../../domain/documents'
import { createPageGrid, type GridProposal, type PageGrid } from '../../domain/pagegrid'
import { fakeHandle } from './fakePdfEngine'
import { NotesPane, type NotesGrid } from './NotesPane'

const chale: PatternDocument = { id: 'a', projectId: 'p1', name: 'Châle', pageCount: 4, addedAt: 1 }
const proposal: GridProposal = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 10, rows: 8 }
const torsades: Clip = { id: 'c1', documentId: 'a', name: 'Torsades', page: 2, region: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }, createdAt: 1 }
const noInk = { strokes: [], error: null, add: vi.fn(), remove: vi.fn(), undo: vi.fn(), clearPage: vi.fn() }

interface Options {
  current?: PageGrid
  detect?: () => Promise<GridProposal | null>
  clips?: readonly Clip[]
  activeClipId?: string | null
  withGrid?: boolean
  row?: number
  stitch?: number
}

function setup({ current, detect = async () => proposal, clips = [], activeClipId = null, withGrid = true, row = 1, stitch = 1 }: Options = {}) {
  const grid: NotesGrid = { current, row, stitch, onStitch: vi.fn(), onChange: vi.fn(), detect: vi.fn(detect) }
  const user = userEvent.setup()
  const clipApi = { clips, error: null, add: vi.fn(), rename: vi.fn(), remove: vi.fn() }
  const view = render(
    <NotesPane
      documents={[chale]}
      selected={chale}
      handle={fakeHandle(4)}
      status="ready"
      error={null}
      page={2}
      size="small"
      clips={clipApi}
      ink={noInk}
      activeClipId={activeClipId}
      onSelect={vi.fn()}
      onAdd={vi.fn()}
      onSize={vi.fn()}
      onSelectClip={vi.fn()}
      fill
      {...(withGrid ? { grid } : {})}
    />,
  )
  return { user, grid, ...view }
}

/** Attend que la page soit affichée : avant, aucun calque n'existe, et un « absent » ne prouverait rien. */
const pageShown = () => waitFor(() => expect(screen.getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())

const addButton = () => screen.getByRole('button', { name: 'Ajouter une grille à cette page' })

describe('<NotesPane /> — grille repérée sur le PDF', () => {
  it('ne propose pas de grille hors patron écrit (le projet a déjà la sienne)', () => {
    setup({ withGrid: false })
    expect(screen.queryByRole('button', { name: /grille/i })).not.toBeInTheDocument()
  })

  it('cherche la grille, la propose en surimpression, et ne l’enregistre qu’une fois validée', async () => {
    const { user, grid, container } = setup()
    await user.click(addButton())
    expect(await screen.findByText('10 colonnes × 8 rangs')).toBeInTheDocument()
    expect(container.querySelector('.grid-overlay[data-mode="proposal"]')).toBeInTheDocument()
    expect(grid.onChange).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Utiliser' }))
    expect(grid.onChange).toHaveBeenCalledWith(createPageGrid({ documentId: 'a', page: 2, ...proposal }))
    expect(container.querySelector('.grid-bar')).not.toBeInTheDocument()
  })

  it('place le focus sur la barre à chaque étape, puis le rend au bouton', async () => {
    const { user } = setup()
    await user.click(addButton())
    expect(await screen.findByRole('button', { name: 'Ignorer' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Ignorer' }))
    expect(addButton()).toHaveFocus()
  })

  it('passe au réglage à la main, avec les poignées du cadre', async () => {
    const { user, container } = setup()
    await user.click(addButton())
    await user.click(await screen.findByRole('button', { name: 'Corriger' }))
    expect(container.querySelector('.grid-overlay[data-mode="manual"]')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Coin haut gauche du cadre' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Plus de rangs' }))
    expect(screen.getByRole('status', { name: 'Rangs' })).toHaveTextContent('9')
  })

  it('règle à la main quand rien n’est détecté', async () => {
    const { user } = setup({ detect: async () => null })
    await user.click(addButton())
    expect(await screen.findByText(/Aucune grille trouvée/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Utiliser cette grille' })).toBeInTheDocument()
  })

  it('Échap abandonne l’ajout sans rien enregistrer', async () => {
    const { user, grid } = setup()
    await user.click(addButton())
    await screen.findByText('10 colonnes × 8 rangs')
    await user.keyboard('{Escape}')
    expect(screen.queryByText('10 colonnes × 8 rangs')).not.toBeInTheDocument()
    expect(grid.onChange).not.toHaveBeenCalled()
  })

  describe('avec une grille enregistrée sur cette page', () => {
    const current = createPageGrid({ documentId: 'a', page: 2, ...proposal })

    it('surligne le rang du diagramme et marque la colonne', async () => {
      const { container } = setup({ current, row: 10, stitch: 3 })
      await pageShown()
      expect(container.querySelector('.grid-overlay[data-mode="track"]')).toBeInTheDocument()
      // Rang 10 du projet = rang 2 d'un diagramme de 8 rangs : la bande commence à 0,6 − 2 × 0,05 = 0,5.
      expect(Number(container.querySelector('.grid-band')?.getAttribute('y'))).toBeCloseTo(0.5)
      expect(screen.getByRole('status', { name: 'Colonne en cours' })).toHaveTextContent('Colonne 3 / 10')
    })

    it('déplace la colonne avec les boutons', async () => {
      const { user, grid } = setup({ current, stitch: 3 })
      await user.click(screen.getByRole('button', { name: 'Colonne suivante (vers la gauche)' }))
      expect(grid.onStitch).toHaveBeenCalledWith(4)
    })

    it('rouvre le réglage, et peut retirer la grille', async () => {
      const { user, grid } = setup({ current })
      await user.click(screen.getByRole('button', { name: 'Régler la grille' }))
      await user.click(screen.getByRole('button', { name: 'Retirer la grille' }))
      await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer la grille' }))
      expect(grid.onChange).toHaveBeenCalledWith(null)
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Sûr ? Retirer la grille' })).not.toBeInTheDocument())
    })
  })

  it('n’affiche pas la grille d’une autre page, et propose d’en ajouter une ici', async () => {
    const { container } = setup({ current: createPageGrid({ documentId: 'a', page: 3, ...proposal }) })
    await pageShown()
    expect(container.querySelector('.grid-overlay')).not.toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Colonne en cours' })).not.toBeInTheDocument()
    expect(addButton()).toBeInTheDocument()
  })

  it('ne propose pas de grille sur une capture de zone', async () => {
    const { container } = setup({
      current: createPageGrid({ documentId: 'a', page: 2, ...proposal }),
      clips: [torsades],
      activeClipId: 'c1',
    })
    await pageShown()
    expect(container.querySelector('.grid-overlay')).not.toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Colonne en cours' })).not.toBeInTheDocument()
    expect(addButton()).toBeDisabled()
  })

  it('se met de côté pendant le dessin', async () => {
    const { user, container } = setup({ current: createPageGrid({ documentId: 'a', page: 2, ...proposal }) })
    await pageShown()
    expect(container.querySelector('.grid-overlay')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Dessiner sur la page' }))
    expect(container.querySelector('.grid-overlay')).not.toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Colonne en cours' })).not.toBeInTheDocument()
  })
})
