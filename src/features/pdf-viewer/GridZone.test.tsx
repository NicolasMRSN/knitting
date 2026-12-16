import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createPageGrid, gridRegion, inRegion, MARK_COLORS, rowBand, type PageGrid } from '../../domain/pagegrid'
import type { MarkerColors, RowMarkerMode } from '../../domain/projects'
import { fakeHandle } from './fakePdfEngine'
import type { PatternInk } from './useStrokes'
import { GridZone } from './GridZone'

const grid: PageGrid = createPageGrid({
  id: 'g1',
  name: 'Talon',
  documentId: 'd1',
  page: 2,
  box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 },
  columns: 10,
  rows: 8,
})

interface Options {
  grid?: PageGrid
  stitch?: number
  showRuns?: boolean
  onCell?: (row: number, column: number) => void
  ink?: PatternInk
  proposal?: { cells: readonly string[]; color: string }
  columnHidden?: boolean
  rowMode?: RowMarkerMode
  colors?: MarkerColors
  drawing?: boolean
}

function setup({ grid: shown = grid, stitch = 1,showRuns = true, onCell, ink, proposal, rowMode, colors, columnHidden = false, drawing = false }: Options = {}) {
  const handle = fakeHandle(4)
  const onStitch = vi.fn()
  const onDrawingEnd = vi.fn()
  const user = userEvent.setup()
  const view = render(
    <GridZone handle={handle} grid={shown} stitch={stitch}showRuns={showRuns} onStitch={onStitch} {...(onCell ? { onCell } : {})} {...(ink ? { ink } : {})} {...(proposal ? { proposal } : {})} {...(rowMode ? { rowMode } : {})} {...(colors ? { colors } : {})} columnHidden={columnHidden} drawing={drawing} onDrawingEnd={onDrawingEnd} />,
  )
  return { user, handle, onStitch, onDrawingEnd, ...view }
}

const pageShown = () => waitFor(() => expect(screen.getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())

const tapCenter = () => {
  const surface = screen.getByTestId('notes-surface')
  fireEvent.pointerDown(surface, { pointerId: 1, clientX: 180, clientY: 260, button: 0 })
  fireEvent.pointerUp(surface, { pointerId: 1, clientX: 180, clientY: 260 })
}

describe('<GridZone />', () => {
  it('montre les cases proposées directement dans la couleur choisie, telles qu’elles seront coloriées (retour QA)', async () => {
    const shown = createPageGrid({ ...grid, marks: { '1,1': MARK_COLORS[0] } })
    const { container } = setup({ grid: shown, onCell: vi.fn(), proposal: { cells: ['1,1', '2,2'], color: MARK_COLORS[2] } })
    await pageShown()
    const proposed = [...container.querySelectorAll('.grid-proposal')]
    expect(proposed.map((cell) => cell.getAttribute('fill'))).toEqual([MARK_COLORS[2], MARK_COLORS[2]])
    expect(container.querySelectorAll('.grid-mark')).toHaveLength(2)
    // Le quadrillage est redessiné sur elles aussi : il ne disparaît jamais.
    expect(container.querySelector('.grid-mark-lines')?.getAttribute('d')?.match(/M/g)).toHaveLength(2)
  })

  it('montre seulement la zone de la grille, recadrée dans la page du PDF, avec une marge pour les numéros', async () => {
    const { handle } = setup()
    await pageShown()
    await waitFor(() => expect(handle.renders.length).toBeGreaterThan(0))
    const region = handle.renders.at(-1)?.region
    expect(handle.renders.at(-1)?.page).toBe(2)
    expect(region?.x).toBeLessThan(0.1)
    expect(region?.y).toBeLessThan(0.2)
    expect((region?.x ?? 0) + (region?.w ?? 0)).toBeGreaterThan(0.9)
    expect((region?.y ?? 0) + (region?.h ?? 0)).toBeGreaterThan(0.6)
    expect(region?.w).toBeLessThan(1)
  })

  it('surligne le rang du diagramme, marque la colonne et numérote la grille', async () => {
    const { container } = setup({ stitch: 3 })
    await pageShown()
    const overlay = container.querySelector('.grid-overlay[data-mode="track"]')
    expect(overlay).toBeInTheDocument()
    expect(overlay?.querySelectorAll('.grid-row-number')).toHaveLength(8)
    expect(overlay?.querySelectorAll('.grid-column-number')).toHaveLength(10)
    expect(container.querySelector('.grid-band')).toBeInTheDocument()
    expect(container.querySelector('.grid-cursor')).toBeInTheDocument()
  })

  it('surligne la place propre à la grille, d’après les rangs tricotés dessus (retour QA du 12 déc.)', async () => {
    const worked = createPageGrid({ ...grid, done: 11 })
    const shown = setup({ grid: worked })
    await pageShown()
    // 11 rangs tricotés sur une grille de 8 : on est au 4ᵉ rang du diagramme.
    const region = gridRegion(worked.box)
    const top = rowBand(inRegion(worked, region), 4).top * 100
    expect(Number.parseFloat(shown.container.querySelector<HTMLElement>('.grid-band')?.style.top ?? '')).toBeCloseTo(top)
  })

  it('reprend le mode et les couleurs choisis pour les marqueurs', async () => {
    const { container } = setup({ rowMode: 'inverted', colors: { row: '#3a78c2', column: '#2f5d62', veil: '#7846a0' } })
    await pageShown()
    expect(container.querySelector<HTMLElement>('.grid-veil')?.style.background).toBe('rgba(120, 70, 160, 0.38)')
    expect(container.querySelector<HTMLElement>('.grid-cursor')?.style.background).toBe('rgb(47, 93, 98)')
    expect(container.querySelector('.grid-band')).not.toBeInTheDocument()
  })

  it('pose le trait là où l’on touche la grille, pas au milieu de la case', async () => {
    const { onStitch } = setup()
    await pageShown()
    tapCenter()
    const [, offset] = onStitch.mock.calls[0] as [number, number]
    expect(offset).toBeGreaterThanOrEqual(0)
    expect(offset).toBeLessThanOrEqual(1)
  })

  it('colonne masquée : toucher une case ne déplace rien qu’on ne verrait pas', async () => {
    const { onStitch, container } = setup({ columnHidden: true })
    await pageShown()
    tapCenter()
    expect(onStitch).not.toHaveBeenCalled()
    expect(container.querySelector('.grid-cursor')).not.toBeInTheDocument()
  })

  it('déplace la colonne en touchant une case', async () => {
    const { onStitch } = setup()
    await pageShown()
    tapCenter()
    expect(onStitch).toHaveBeenCalledOnce()
    const [column] = onStitch.mock.calls[0] as [number]
    expect(column).toBeGreaterThanOrEqual(1)
    expect(column).toBeLessThanOrEqual(10)
  })

  it('colore les cases marquées et numérote les suites quand on le demande', async () => {
    const marks = Object.fromEntries([3, 4, 5, 6, 7].map((column) => [`2,${column}`, MARK_COLORS[0]]))
    const colored = createPageGrid({ ...grid, marks })
    const shown = setup({ grid: colored, showRuns: true })
    await pageShown()
    expect(shown.container.querySelectorAll('.grid-mark')).toHaveLength(5)
    expect(shown.container.querySelector('.grid-run')).toHaveTextContent('5')
    shown.unmount()
    const hidden = setup({ grid: colored, showRuns: false })
    await pageShown()
    expect(hidden.container.querySelector('.grid-run')).not.toBeInTheDocument()
  })

  it('en coloriage, toucher une case la colore au lieu de déplacer la colonne', async () => {
    const onCell = vi.fn()
    const { onStitch } = setup({ onCell })
    await pageShown()
    tapCenter()
    expect(onStitch).not.toHaveBeenCalled()
    expect(onCell).toHaveBeenCalledOnce()
    const [row, column] = onCell.mock.calls[0] as [number, number]
    expect(row).toBeGreaterThanOrEqual(1)
    expect(row).toBeLessThanOrEqual(8)
    expect(column).toBeGreaterThanOrEqual(1)
    expect(column).toBeLessThanOrEqual(10)
  })

  it('ne considère pas un glissé comme un tap', async () => {
    const { onStitch } = setup()
    await pageShown()
    const surface = screen.getByTestId('notes-surface')
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 180, clientY: 260, button: 0 })
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 230, clientY: 300 })
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 230, clientY: 300 })
    expect(onStitch).not.toHaveBeenCalled()
  })

  it('montre toute la grille d’emblée (tout voir), jamais calée en haut de page : le rang 1 est en bas', async () => {
    setup()
    await pageShown()
    const page = screen.getByTestId('notes-surface').querySelector<HTMLElement>('.notes-page')
    // translate(Xpx, Ypx) scale(S) : le conteneur est plus haut que la grille, qui flotte donc au milieu (Y > 0).
    const offsetY = Number.parseFloat(page?.style.transform.split(',')[1] ?? '')
    expect(offsetY).toBeGreaterThan(0)
  })

  it('porte le nom de la grille, pour les lecteurs d’écran', () => {
    setup()
    expect(screen.getByRole('region', { name: 'Grille suivie : Talon' })).toBeInTheDocument()
  })

  describe('marqueur de colonne', () => {
    it('se glisse au doigt : poignée sur le trait, qui envoie la colonne sous le doigt', async () => {
      const { onStitch } = setup({ stitch: 3 })
      await pageShown()
      const handle = screen.getByRole('slider', { name: 'Marqueur de colonne' })
      expect(handle).toHaveAttribute('aria-valuenow', '3')
      const page = screen.getByTestId('notes-surface').querySelector<HTMLElement>('.notes-page') as HTMLElement
      page.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) })
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 300, clientY: 100 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 40, clientY: 100 })
      fireEvent.pointerUp(handle, { pointerId: 1 })
      expect(onStitch).toHaveBeenCalled()
      expect(onStitch.mock.lastCall?.[0]).toBeGreaterThan(3)
    })

    it('en coloriage, pas de poignée : toucher une case sert à la colorer', async () => {
      setup({ onCell: vi.fn() })
      await pageShown()
      expect(screen.queryByRole('slider', { name: 'Marqueur de colonne' })).not.toBeInTheDocument()
    })

    it('reste à l’écran quand on avance zoomé : la vue suit le trait', async () => {
      const view = setup({ stitch: 1 })
      await pageShown()
      const surface = screen.getByTestId('notes-surface')
      for (let i = 0; i < 6; i++) {
        fireEvent.wheel(surface, { ctrlKey: true, deltaY: -Math.log(1.25) / 0.002, clientX: 340, clientY: 260 })
      }
      const columnScreenX = () => {
        const page = surface.querySelector<HTMLElement>('.notes-page') as HTMLElement
        const [tx = 0] = page.style.transform.split(',').map((part) => Number.parseFloat(part.replace('translate(', '')))
        const scale = Number.parseFloat(page.style.transform.split('scale(')[1] ?? '1')
        // Le trait est au milieu de sa colonne tant qu'on ne l'a pas posé ailleurs.
        const cursor = surface.querySelector<HTMLElement>('.grid-cursor')
        const x1 = Number.parseFloat(cursor?.style.left ?? '') / 100
        return tx + x1 * Number.parseFloat(page.style.width) * scale
      }
      expect(columnScreenX()).toBeGreaterThan(0)
      view.rerender(<GridZone handle={view.handle} grid={grid} stitch={10} showRuns onStitch={view.onStitch} />)
      await waitFor(() => {
        expect(columnScreenX()).toBeGreaterThan(0)
        expect(columnScreenX()).toBeLessThan(360)
      })
    })
  })

  describe('en coloriage', () => {
    it('montre la grille à colorier, sans rang surligné : une autre grille que la suivie peut s’y colorier', async () => {
      const { container } = setup({ onCell: vi.fn() })
      await pageShown()
      expect(container.querySelector('.grid-overlay[data-mode="paint"]')).toBeInTheDocument()
      expect(container.querySelector('.grid-band')).not.toBeInTheDocument()
    })

    it('ne colore rien hors de la grille : le reste du PDF n’est pas touché', async () => {
      const onCell = vi.fn()
      setup({ onCell })
      await pageShown()
      const surface = screen.getByTestId('notes-surface')
      // Coin haut gauche du conteneur : dans la marge autour de la grille, donc hors des cases.
      fireEvent.pointerDown(surface, { pointerId: 1, clientX: 2, clientY: 2, button: 0 })
      fireEvent.pointerUp(surface, { pointerId: 1, clientX: 2, clientY: 2 })
      expect(onCell).not.toHaveBeenCalled()
    })
  })

  describe('gribouiller dans cette fenêtre', () => {
    const makeInk = (): PatternInk => ({
      strokes: [],
      error: null,
      add: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
      undo: vi.fn(async () => undefined),
      clearPage: vi.fn(async () => undefined),
    })

    it('sans trait à porter (pas de calque), pas d’outils de dessin', () => {
      setup({ drawing: true })
      expect(screen.queryByRole('toolbar', { name: 'Outils de dessin' })).not.toBeInTheDocument()
    })

    it('le crayon n’est plus posé sur la grille : il est à côté de la liste des grilles (retour QA)', () => {
      setup({ ink: makeInk() })
      expect(screen.queryByRole('button', { name: 'Dessiner sur la grille' })).not.toBeInTheDocument()
      expect(screen.queryByRole('toolbar', { name: 'Outils de dessin' })).not.toBeInTheDocument()
    })

    it('en dessin, les outils sont sous la grille ; « Terminer » et Échap les referment', async () => {
      const { user, onDrawingEnd } = setup({ ink: makeInk(), drawing: true })
      expect(screen.getByRole('toolbar', { name: 'Outils de dessin' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Terminer le dessin' }))
      expect(onDrawingEnd).toHaveBeenCalledOnce()
      await user.keyboard('{Escape}')
      expect(onDrawingEnd).toHaveBeenCalledTimes(2)
    })

    it('un trait tracé ici est enregistré sur la page de la grille, et ne déplace pas la colonne', async () => {
      const ink = makeInk()
      const { onStitch } = setup({ ink, drawing: true })
      await pageShown()
      const surface = screen.getByTestId('notes-surface')
      fireEvent.pointerDown(surface, { pointerId: 1, clientX: 150, clientY: 200, button: 0 })
      fireEvent.pointerMove(surface, { pointerId: 1, clientX: 220, clientY: 260 })
      fireEvent.pointerUp(surface, { pointerId: 1, clientX: 220, clientY: 260 })
      expect(ink.add).toHaveBeenCalledOnce()
      expect(ink.add).toHaveBeenCalledWith(expect.objectContaining({ page: 2, kind: 'pen' }))
      expect(onStitch).not.toHaveBeenCalled()
    })

    it('annuler et tout effacer concernent la page de la grille', async () => {
      const ink = makeInk()
      const { user } = setup({ ink: { ...ink, strokes: [{ id: 's', documentId: 'd1', page: 2, kind: 'pen', size: 'medium', color: '#d3334f', points: [{ x: 0.5, y: 0.5 }], zone: 'zone', createdAt: 1 }] }, drawing: true })
      await user.click(screen.getByRole('button', { name: 'Annuler le dernier trait' }))
      expect(ink.undo).toHaveBeenCalledWith(2)
    })
  })
})
