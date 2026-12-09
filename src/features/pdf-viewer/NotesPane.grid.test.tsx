import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Clip, PatternDocument } from '../../domain/documents'
import { createPageGrid, DEFAULT_PROPOSAL, MARK_COLORS, type GridProposal, type PageGrid } from '../../domain/pagegrid'
import { fakeHandle } from './fakePdfEngine'
import { NotesPane } from './NotesPane'
import { useGridSetup, type NewGrid } from './useGridSetup'

const chale: PatternDocument = { id: 'a', projectId: 'p1', name: 'Châle', pageCount: 4, addedAt: 1 }
const proposal: GridProposal = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 10, rows: 8 }
const torsades: Clip = { id: 'c1', documentId: 'a', name: 'Torsades', page: 2, region: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }, createdAt: 1 }
const noInk = { strokes: [], error: null, add: vi.fn(), remove: vi.fn(), undo: vi.fn(), clearPage: vi.fn() }

const gridOf = (id: string, name: string, page: number, over: Partial<Parameters<typeof createPageGrid>[0]> = {}): PageGrid =>
  createPageGrid({ id, name, documentId: 'a', page, ...proposal, ...over })

interface Options {
  all?: readonly PageGrid[]
  activeId?: string
  detect?: () => Promise<GridProposal | null>
  clips?: readonly Clip[]
  activeClipId?: string | null
  withGrids?: boolean
  row?: number
  stitch?: number
  showRuns?: boolean
}

interface Callbacks {
  onCreate: (grid: NewGrid) => void
  onUpdate: (id: string, change: GridProposal) => void
  onRemove: (id: string) => void
}

/** Le suivi tient l'ajout de grille (useGridSetup) : le bouton « Régler » joue le rôle de la fiche d'une grille. */
function Harness({ options, callbacks, detect }: { options: Options; callbacks: Callbacks; detect: () => Promise<GridProposal | null> }) {
  const { all = [], activeId, clips = [], activeClipId = null, withGrids = true, row = 1, stitch = 1, showRuns = false } = options
  const [handle] = useState(() => fakeHandle(4))
  const setup = useGridSetup({ handle, documentId: 'a', page: 2, ...callbacks, detect })
  const clipApi = { clips, error: null, add: vi.fn(), rename: vi.fn(), remove: vi.fn() }
  const first = all[0]
  return (
    <>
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
        {...(withGrids ? { grids: { all, activeId, row, stitch, showRuns, setup } } : {})}
      />
    </>
  )
}

function setup(options: Options = {}) {
  const callbacks = { onCreate: vi.fn(), onUpdate: vi.fn(), onRemove: vi.fn() }
  const detect = vi.fn(options.detect ?? (async () => proposal))
  const user = userEvent.setup()
  const view = render(<Harness options={options} callbacks={callbacks} detect={detect} />)
  return { user, detect, ...callbacks, ...view }
}

/** Attend que la page soit affichée : avant, aucun calque n'existe, et un « absent » ne prouverait rien. */
const pageShown = () => waitFor(() => expect(screen.getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())

const addButton = () => screen.getByRole('button', { name: 'Ajouter une grille à cette page' })

describe('<NotesPane /> — grilles repérées sur le PDF', () => {
  it('ne propose pas de grille hors patron écrit (le projet a déjà la sienne)', () => {
    setup({ withGrids: false })
    expect(screen.queryByRole('button', { name: /grille/i })).not.toBeInTheDocument()
  })

  it('« ＋ Grille » ouvre le réglage à la main, cadre au milieu de la page, sans rien chercher', async () => {
    const { user, detect, onCreate, container } = setup()
    await user.click(addButton())
    expect(container.querySelector('.grid-overlay[data-mode="manual"]')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Coin haut gauche du cadre' })).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: 'Colonnes' })).toHaveValue(DEFAULT_PROPOSAL.columns)
    expect(detect).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Utiliser cette grille' }))
    expect(onCreate).toHaveBeenCalledWith({ documentId: 'a', page: 2, ...DEFAULT_PROPOSAL })
    expect(container.querySelector('.grid-bar')).not.toBeInTheDocument()
  })

  it('« Reconnaître la grille » la propose en surimpression, et ne l’enregistre qu’une fois validée', async () => {
    const { user, onCreate, container } = setup()
    await user.click(addButton())
    await user.click(screen.getByRole('button', { name: /Reconnaître la grille/ }))
    expect(await screen.findByText('10 colonnes × 8 rangs')).toBeInTheDocument()
    expect(container.querySelector('.grid-overlay[data-mode="proposal"]')).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Utiliser' }))
    expect(onCreate).toHaveBeenCalledWith({ documentId: 'a', page: 2, ...proposal })
  })

  it('ignorer la proposition ramène au réglage ; ajuster le garde avec les valeurs trouvées', async () => {
    const { user } = setup()
    await user.click(addButton())
    await user.click(screen.getByRole('button', { name: /Reconnaître la grille/ }))
    await user.click(await screen.findByRole('button', { name: 'Ignorer' }))
    expect(screen.getByRole('spinbutton', { name: 'Colonnes' })).toHaveValue(DEFAULT_PROPOSAL.columns)
    await user.click(screen.getByRole('button', { name: /Reconnaître la grille/ }))
    await user.click(await screen.findByRole('button', { name: 'Ajuster' }))
    expect(screen.getByRole('spinbutton', { name: 'Colonnes' })).toHaveValue(10)
    await user.click(screen.getByRole('button', { name: 'Plus de rangs' }))
    expect(screen.getByRole('spinbutton', { name: 'Rangs' })).toHaveValue(9)
  })

  it('dit quand rien n’est reconnu, et laisse régler à la main', async () => {
    const { user } = setup({ detect: async () => null })
    await user.click(addButton())
    await user.click(screen.getByRole('button', { name: /Reconnaître la grille/ }))
    expect(await screen.findByText(/Aucune grille trouvée/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Utiliser cette grille' })).toBeInTheDocument()
  })

  it('met le focus sur la barre au démarrage, puis le rend au bouton à la fin', async () => {
    const { user } = setup()
    await user.click(addButton())
    expect(document.querySelector('.grid-bar')?.contains(document.activeElement)).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(addButton()).toHaveFocus()
  })

  it('Échap abandonne l’ajout sans rien enregistrer', async () => {
    const { user, onCreate, container } = setup()
    await user.click(addButton())
    await user.keyboard('{Escape}')
    expect(container.querySelector('.grid-bar')).not.toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
  })

  describe('avec des grilles enregistrées', () => {
    const talon = gridOf('g1', 'Talon', 2)
    const pied = gridOf('g2', 'Pied', 2, { box: { left: 0.1, top: 0.65, right: 0.9, bottom: 0.9 }, columns: 6, rows: 4 })

    it('surligne le rang et marque la colonne de la grille suivie ; les autres sont en pointillés avec leur nom', async () => {
      const { container } = setup({ all: [talon, pied], activeId: 'g1', row: 10, stitch: 3 })
      await pageShown()
      const track = container.querySelector('.grid-overlay[data-mode="track"]')
      expect(track).toBeInTheDocument()
      // Rang 10 du projet = rang 2 d'un diagramme de 8 rangs : la bande commence à 0,6 − 2 × 0,05 = 0,5.
      expect(Number(track?.querySelector('.grid-band')?.getAttribute('y'))).toBeCloseTo(0.5)
      expect(container.querySelector('.grid-overlay[data-mode="other"]')).toBeInTheDocument()
      expect(screen.getByText('Pied')).toHaveClass('grid-name')
    })

    it('montre les cases colorées de la grille suivie, avec le nombre des suites quand on le demande', async () => {
      const marks = Object.fromEntries([3, 4, 5, 6, 7].map((column) => [`1,${column}`, MARK_COLORS[0]]))
      const colored = gridOf('g1', 'Talon', 2, { marks })
      const { container } = setup({ all: [colored], activeId: 'g1', showRuns: true })
      await pageShown()
      expect(container.querySelectorAll('.grid-mark')).toHaveLength(5)
      expect(container.querySelector('.grid-run')).toHaveTextContent('5')
    })

    it('ne montre plus la barre de colonne : elle est avec le conteneur de la grille', async () => {
      setup({ all: [talon], activeId: 'g1', stitch: 3 })
      await pageShown()
      expect(screen.queryByRole('status', { name: 'Colonne en cours' })).not.toBeInTheDocument()
    })

    it('n’affiche pas les grilles d’une autre page, et propose d’en ajouter une ici', async () => {
      const { container } = setup({ all: [gridOf('g3', 'Ailleurs', 3)], activeId: 'g3' })
      await pageShown()
      expect(container.querySelector('.grid-overlay')).not.toBeInTheDocument()
      expect(addButton()).toBeInTheDocument()
    })

    it('règle une grille enregistrée : elle est mise à jour, pas dupliquée', async () => {
      const { user, onUpdate, onCreate, container } = setup({ all: [talon], activeId: 'g1' })
      await user.click(screen.getByRole('button', { name: 'Régler Talon' }))
      expect(container.querySelector('.grid-overlay[data-mode="manual"]')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Moins de colonnes' }))
      await user.click(screen.getByRole('button', { name: 'Utiliser cette grille' }))
      expect(onUpdate).toHaveBeenCalledWith('g1', { ...proposal, columns: 9 })
      expect(onCreate).not.toHaveBeenCalled()
    })

    it('peut retirer la grille qu’on règle, en deux appuis', async () => {
      const { user, onRemove } = setup({ all: [talon], activeId: 'g1' })
      await user.click(screen.getByRole('button', { name: 'Régler Talon' }))
      await user.click(screen.getByRole('button', { name: 'Retirer la grille' }))
      expect(onRemove).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer la grille' }))
      expect(onRemove).toHaveBeenCalledWith('g1')
    })

    it('ne propose pas de grille sur une capture de zone', async () => {
      const { container } = setup({ all: [talon], activeId: 'g1', clips: [torsades], activeClipId: 'c1' })
      await pageShown()
      expect(container.querySelector('.grid-overlay')).not.toBeInTheDocument()
      expect(addButton()).toBeDisabled()
    })

    it('se met de côté pendant le dessin', async () => {
      const { user, container } = setup({ all: [talon], activeId: 'g1' })
      await pageShown()
      expect(container.querySelector('.grid-overlay')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Dessiner sur la page' }))
      expect(container.querySelector('.grid-overlay')).not.toBeInTheDocument()
    })
  })
})
