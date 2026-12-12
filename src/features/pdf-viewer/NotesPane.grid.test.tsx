import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Clip, PatternDocument } from '../../domain/documents'
import { createPageGrid, DEFAULT_PROPOSAL, type GridProposal, type PageDetection, type PageGrid } from '../../domain/pagegrid'
import { fakeHandle } from './fakePdfEngine'
import { NotesPane } from './NotesPane'
import { useGridSetup, type GridChange, type NewGrid } from './useGridSetup'

const chale: PatternDocument = { id: 'a', projectId: 'p1', name: 'Châle', pageCount: 4, addedAt: 1 }
const proposal: GridProposal = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 10, rows: 8 }
const torsades: Clip = { id: 'c1', documentId: 'a', name: 'Torsades', page: 2, region: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }, createdAt: 1 }
const noInk = { strokes: [], error: null, add: vi.fn(), remove: vi.fn(), undo: vi.fn(), clearPage: vi.fn() }

const gridOf = (id: string, name: string, page: number, over: Partial<Parameters<typeof createPageGrid>[0]> = {}): PageGrid =>
  createPageGrid({ id, name, documentId: 'a', page, ...proposal, ...over })

interface Options {
  all?: readonly PageGrid[]
  detect?: () => Promise<PageDetection>
  clips?: readonly Clip[]
  activeClipId?: string | null
  withGrids?: boolean
}

interface Callbacks {
  onCreate: (grid: NewGrid) => void
  onUpdate: (id: string, change: GridChange) => void
  onRemove: (id: string) => void
}

/**
 * Le suivi tient l'ajout de grille (useGridSetup) : « Ajouter une grille » et « Régler » jouent le rôle de la rangée des
 * grilles, au-dessus du conteneur. La zone de rappel, elle, ne propose plus rien de tout ça.
 */
function Harness({ options, callbacks, detect }: { options: Options; callbacks: Callbacks; detect: () => Promise<PageDetection> }) {
  const { all = [], clips = [], activeClipId = null, withGrids = true } = options
  const [handle] = useState(() => fakeHandle(4))
  const setup = useGridSetup({ handle, documentId: 'a', page: 2, ...callbacks, detect })
  const clipApi = { clips, error: null, add: vi.fn(), rename: vi.fn(), remove: vi.fn() }
  const first = all[0]
  return (
    <>
      <button type="button" onClick={() => setup.start()}>
        Ajouter une grille
      </button>
      {first && (
        <button type="button" onClick={() => setup.edit(first)}>
          Régler {first.name}
        </button>
      )}
      <NotesPane
        documents={[chale]}
        selected={chale}
        handle={handle}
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
        {...(withGrids ? { grids: { setup } } : {})}
      />
    </>
  )
}

function setup(options: Options = {}) {
  const callbacks = { onCreate: vi.fn(), onUpdate: vi.fn(), onRemove: vi.fn() }
  const detect = vi.fn(options.detect ?? (async () => ({ proposal, lines: { vertical: [], horizontal: [] } })))
  const user = userEvent.setup()
  const view = render(<Harness options={options} callbacks={callbacks} detect={detect} />)
  return { user, detect, ...callbacks, ...view }
}

/** Attend que la page soit affichée : avant, aucun calque n'existe, et un « absent » ne prouverait rien. */
const pageShown = () => waitFor(() => expect(screen.getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())

const addButton = () => screen.getByRole('button', { name: 'Ajouter une grille' })

describe('<NotesPane /> — pose des grilles repérées sur le PDF', () => {
  it('ne propose aucun ajout de grille dans la zone de rappel : un seul endroit, en haut', async () => {
    setup()
    await pageShown()
    const notes = screen.getByRole('region', { name: 'Notes et page du PDF' })
    expect(within(notes).queryByRole('button', { name: /grille/i })).not.toBeInTheDocument()
  })

  it('hors patron écrit, le crayon des notes reste, dans le menu ⋯', async () => {
    const { user } = setup({ withGrids: false })
    await pageShown()
    await user.click(screen.getByRole('button', { name: 'Options des notes' }))
    expect(screen.getByRole('menuitem', { name: /Dessiner sur la page/ })).toBeInTheDocument()
  })

  it('ajouter une grille lance tout de suite la recherche, puis propose le cadre trouvé, à ajuster aux coins', async () => {
    const { user, detect, onCreate, container } = setup()
    await user.click(addButton())
    expect(detect).toHaveBeenCalledOnce()
    expect(await screen.findByText(/Grille trouvée automatiquement/)).toBeInTheDocument()
    expect(container.querySelector('.grid-overlay[data-mode="manual"]')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Coin haut gauche du cadre' })).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: 'Colonnes' })).toHaveValue(10)
    expect(onCreate).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Utiliser cette grille' }))
    expect(onCreate).toHaveBeenCalledWith({ documentId: 'a', page: 2, ...proposal })
    expect(container.querySelector('.grid-bar')).not.toBeInTheDocument()
  })

  it('règle les lignes une à une : on en coupe une en deux, la grille enregistrée garde ce réglage', async () => {
    const { user, onCreate } = setup()
    await user.click(addButton())
    await screen.findByText(/Grille trouvée automatiquement/)
    // La ligne bleue n'apparaît qu'à la demande.
    expect(screen.queryByRole('button', { name: 'Ligne 1 des colonnes' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Corriger une ligne mal placée' }))
    expect(screen.getByRole('button', { name: 'Ligne 1 des colonnes' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ajouter une colonne ici' }))
    expect(screen.getByRole('spinbutton', { name: 'Colonnes' })).toHaveValue(11)
    expect(screen.getByRole('button', { name: 'Ligne 2 des colonnes' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Utiliser cette grille' }))
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ columns: 11, columnCuts: expect.any(Array) as unknown }))
  })

  it('« Chercher à nouveau » relance la recherche', async () => {
    const { user, detect } = setup()
    await user.click(addButton())
    await user.click(await screen.findByRole('button', { name: /Chercher à nouveau/ }))
    await waitFor(() => expect(detect).toHaveBeenCalledTimes(2))
  })

  it('dit quand rien n’est reconnu, avec le cadre au milieu de la page à régler à la main', async () => {
    const { user } = setup({ detect: async () => ({ proposal: null, lines: { vertical: [], horizontal: [] } }) })
    await user.click(addButton())
    expect(await screen.findByText(/Aucune grille trouvée/)).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: 'Colonnes' })).toHaveValue(DEFAULT_PROPOSAL.columns)
    expect(screen.getByRole('button', { name: 'Utiliser cette grille' })).toBeInTheDocument()
  })

  it('annonce la recherche, qu’on peut abandonner', async () => {
    const { user, onCreate } = setup({ detect: () => new Promise(() => undefined) })
    await user.click(addButton())
    expect(screen.getByRole('status')).toHaveTextContent('Recherche de la grille')
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCreate).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('Échap abandonne l’ajout sans rien enregistrer', async () => {
    const { user, onCreate, container } = setup()
    await user.click(addButton())
    await screen.findByRole('button', { name: 'Utiliser cette grille' })
    await user.keyboard('{Escape}')
    expect(container.querySelector('.grid-bar')).not.toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
  })

  describe('avec des grilles enregistrées', () => {
    const talon = gridOf('g1', 'Talon', 2)
    const pied = gridOf('g2', 'Pied', 2, { box: { left: 0.1, top: 0.65, right: 0.9, bottom: 0.9 }, columns: 6, rows: 4 })

    it('au repos, la page est nue : ni rang, ni colonne, ni pointillés (le suivi est dans le conteneur de la grille)', async () => {
      const { container } = setup({ all: [talon, pied] })
      await pageShown()
      expect(container.querySelector('.grid-overlay')).not.toBeInTheDocument()
      expect(screen.queryByRole('status', { name: 'Colonne en cours' })).not.toBeInTheDocument()
    })

    it('pendant l’ajout, seule la grille en cours de pose est montrée : ni pointillés ni noms des autres', async () => {
      const { user, container } = setup({ all: [talon, pied] })
      await user.click(addButton())
      await screen.findByRole('button', { name: 'Utiliser cette grille' })
      expect(container.querySelector('.grid-overlay[data-mode="manual"]')).toBeInTheDocument()
      expect(container.querySelector('.grid-overlay[data-mode="other"]')).not.toBeInTheDocument()
      expect(screen.queryByText('Pied')).not.toBeInTheDocument()
    })

    it('en réglant une grille enregistrée, les autres restent cachées aussi', async () => {
      const { user, container } = setup({ all: [talon, pied] })
      await user.click(screen.getByRole('button', { name: 'Régler Talon' }))
      expect(container.querySelector('.grid-overlay[data-mode="manual"]')).toBeInTheDocument()
      expect(container.querySelector('.grid-overlay[data-mode="other"]')).not.toBeInTheDocument()
    })

    it('le crayon de l’aperçu sert aussi sur un patron écrit : la page reste nue, sans pointillés', async () => {
      const { user, container } = setup({ all: [talon] })
      await pageShown()
      await user.click(screen.getByRole('button', { name: 'Options des notes' }))
      await user.click(screen.getByRole('menuitem', { name: /Dessiner sur la page/ }))
      expect(screen.getByRole('button', { name: 'Terminer le dessin' })).toBeInTheDocument()
      expect(container.querySelector('.grid-overlay')).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Terminer le dessin' }))
      expect(screen.getByRole('button', { name: 'Options des notes' })).toHaveFocus()
    })

    it('règle une grille enregistrée sans rien chercher : elle est mise à jour, pas dupliquée', async () => {
      const { user, onUpdate, onCreate, detect, container } = setup({ all: [talon] })
      await user.click(screen.getByRole('button', { name: 'Régler Talon' }))
      expect(container.querySelector('.grid-overlay[data-mode="manual"]')).toBeInTheDocument()
      expect(detect).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Moins de colonnes' }))
      await user.click(screen.getByRole('button', { name: 'Utiliser cette grille' }))
      expect(onUpdate).toHaveBeenCalledWith('g1', { ...proposal, columns: 9 })
      expect(onCreate).not.toHaveBeenCalled()
    })

    it('peut retirer la grille qu’on règle, en deux appuis', async () => {
      const { user, onRemove } = setup({ all: [talon] })
      await user.click(screen.getByRole('button', { name: 'Régler Talon' }))
      await user.click(screen.getByRole('button', { name: 'Retirer la grille' }))
      expect(onRemove).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer la grille' }))
      expect(onRemove).toHaveBeenCalledWith('g1')
    })

    it('ne montre rien de la pose sur une capture de zone', async () => {
      const { container } = setup({ all: [talon], clips: [torsades], activeClipId: 'c1' })
      await pageShown()
      expect(container.querySelector('.grid-overlay')).not.toBeInTheDocument()
    })
  })
})
