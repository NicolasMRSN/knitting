import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MARK_COLORS } from '../../domain/pagegrid'
import { GridOverlay } from './GridOverlay'

const grid = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 10, rows: 8 }

/** L'overlay dans une « page » de 1000 × 1000 pixels (jsdom ne fait aucune mise en page). */
function renderInPage(ui: React.ReactElement) {
  const result = render(<div className="notes-page">{ui}</div>)
  const page = result.container.querySelector('.notes-page') as HTMLElement
  page.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 1000, right: 1000, bottom: 1000, x: 0, y: 0, toJSON: () => ({}) })
  return result
}

describe('<GridOverlay />', () => {
  it('trace le cadre et les filets d’une proposition, sans poignée', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="proposal" />)
    expect(container.querySelector('.grid-frame')).toBeInTheDocument()
    expect(container.querySelectorAll('.grid-lines path')).toHaveLength(1)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('surligne le rang et marque la colonne en suivi, sans les filets', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="track" row={1} column={1} />)
    const band = container.querySelector('.grid-band')
    // Rang 1 : en bas du cadre (bas = 0,6 ; hauteur d'un rang = 0,05).
    expect(Number(band?.getAttribute('y'))).toBeCloseTo(0.55)
    expect(Number(band?.getAttribute('height'))).toBeCloseTo(0.05)
    // Colonne 1 : à droite du cadre (milieu de la dernière colonne).
    expect(Number(container.querySelector('.grid-column')?.getAttribute('x1'))).toBeCloseTo(0.86)
    expect(container.querySelector('.grid-lines')).not.toBeInTheDocument()
  })

  it('marque la colonne en suivi même sans qu’on la demande : colonne 1 par défaut', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="track" />)
    expect(container.querySelector('.grid-column')).toBeInTheDocument()
  })

  it('colore les cases marquées, rang 1 en bas et colonne 1 à droite', () => {
    const marks = { '1,1': MARK_COLORS[0], '2,3': MARK_COLORS[1] }
    const { container } = renderInPage(<GridOverlay {...grid} mode="track" row={1} column={1} marks={marks} />)
    const cells = container.querySelectorAll('.grid-mark')
    expect(cells).toHaveLength(2)
    const first = container.querySelector('[data-cell="1,1"]')
    expect(first?.getAttribute('fill')).toBe(MARK_COLORS[0])
    // Case (rang 1, colonne 1) : coin bas droit du cadre (largeur 0,08 ; hauteur 0,05).
    expect(Number(first?.getAttribute('x'))).toBeCloseTo(0.82)
    expect(Number(first?.getAttribute('y'))).toBeCloseTo(0.55)
    expect(Number(first?.getAttribute('width'))).toBeCloseTo(0.08)
    expect(Number(first?.getAttribute('height'))).toBeCloseTo(0.05)
  })

  it('numérote les suites de plus de 3 cases quand on le demande, et seulement alors', () => {
    const marks = Object.fromEntries([3, 4, 5, 6, 7].map((column) => [`2,${column}`, MARK_COLORS[0]]))
    const shown = renderInPage(<GridOverlay {...grid} mode="track" marks={marks} showRuns />)
    expect(screen.getByText('5')).toHaveClass('grid-run')
    shown.unmount()
    renderInPage(<GridOverlay {...grid} mode="track" marks={marks} showRuns={false} />)
    expect(screen.queryByText('5')).not.toBeInTheDocument()
  })

  it('ne numérote pas une suite de 3 cases ou moins', () => {
    const marks = Object.fromEntries([3, 4, 5].map((column) => [`2,${column}`, MARK_COLORS[0]]))
    renderInPage(<GridOverlay {...grid} mode="track" marks={marks} showRuns />)
    expect(screen.queryByText('3')).not.toBeInTheDocument()
  })

  it('numérote les rangs (1 en bas) et les colonnes (1 à droite) hors de la grille, à la demande', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="track" numbered />)
    const rows = [...container.querySelectorAll('.grid-row-number')].map((node) => node.textContent)
    const columns = [...container.querySelectorAll('.grid-column-number')].map((node) => node.textContent)
    expect(rows).toHaveLength(8)
    expect(columns).toHaveLength(10)
    expect(rows[0]).toBe('8')
    expect(rows[7]).toBe('1')
    expect(columns[0]).toBe('10')
    expect(columns[9]).toBe('1')
  })

  it('espère les numéros quand la grille est serrée', () => {
    const tight = { box: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9 }, columns: 60, rows: 60 }
    const { container } = renderInPage(<GridOverlay {...tight} mode="track" numbered />)
    expect(container.querySelectorAll('.grid-row-number').length).toBeLessThan(60)
    expect(container.querySelectorAll('.grid-column-number').length).toBeLessThan(60)
    expect(container.querySelector('.grid-row-number')?.textContent).toBe('60')
  })

  it('montre une grille non suivie en pointillés, avec son nom', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="other" label="Talon" />)
    expect(container.querySelector('.grid-frame')).toBeInTheDocument()
    expect(container.querySelector('.grid-band')).not.toBeInTheDocument()
    expect(screen.getByText('Talon')).toHaveClass('grid-name')
  })

  it('offre deux poignées en calibrage, déplaçables au clavier', async () => {
    const onCorner = vi.fn()
    const user = userEvent.setup()
    renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} />)
    const topLeft = screen.getByRole('button', { name: 'Coin haut gauche du cadre' })
    expect(screen.getByRole('button', { name: 'Coin bas droit du cadre' })).toBeInTheDocument()
    topLeft.focus()
    await user.keyboard('{ArrowRight}')
    expect(onCorner).toHaveBeenLastCalledWith('topLeft', 0.1 + 0.005, 0.2)
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    expect(onCorner).toHaveBeenLastCalledWith('topLeft', 0.1, 0.2 - 0.02)
    await user.keyboard('{ArrowLeft}{ArrowDown}')
    expect(onCorner).toHaveBeenCalledTimes(4)
    await user.keyboard('a')
    expect(onCorner).toHaveBeenCalledTimes(4)
  })

  it('déplace une poignée au doigt, en fractions de la page', () => {
    const onCorner = vi.fn()
    renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} />)
    const bottomRight = screen.getByRole('button', { name: 'Coin bas droit du cadre' })
    fireEvent.pointerDown(bottomRight, { pointerId: 1, clientX: 900, clientY: 600 })
    fireEvent.pointerMove(bottomRight, { pointerId: 1, clientX: 800, clientY: 700 })
    expect(onCorner).toHaveBeenLastCalledWith('bottomRight', 0.8, 0.7)
    fireEvent.pointerUp(bottomRight, { pointerId: 1 })
    fireEvent.pointerMove(bottomRight, { pointerId: 1, clientX: 100, clientY: 100 })
    expect(onCorner).toHaveBeenCalledTimes(1)
  })

  it('ne laisse pas le toucher d’une poignée déplacer la page', () => {
    const onPointerDown = vi.fn()
    render(
      <div onPointerDown={onPointerDown}>
        <div className="notes-page">
          <GridOverlay {...grid} mode="manual" onCorner={vi.fn()} />
        </div>
      </div>,
    )
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Coin haut gauche du cadre' }), { pointerId: 1 })
    expect(onPointerDown).not.toHaveBeenCalled()
  })

  describe('marqueur de colonne déplaçable (suivi)', () => {
    const track = (onColumn = vi.fn(), column = 3) => ({ onColumn, ...renderInPage(<GridOverlay {...grid} mode="track" row={1} column={column} onColumn={onColumn} />) })

    it('est une poignée glissable posée sur la colonne suivie, nommée et bornée pour les lecteurs d’écran', () => {
      track()
      const handle = screen.getByRole('slider', { name: 'Marqueur de colonne' })
      expect(handle).toHaveAttribute('aria-valuemin', '1')
      expect(handle).toHaveAttribute('aria-valuemax', '10')
      expect(handle).toHaveAttribute('aria-valuenow', '3')
      expect(handle).toHaveAttribute('aria-valuetext', 'Colonne 3 sur 10')
    })

    it('suit le doigt : glisser vers la gauche avance la colonne, jusqu’au bord de la grille', () => {
      const { onColumn } = track()
      const handle = screen.getByRole('slider', { name: 'Marqueur de colonne' })
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 660, clientY: 400 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 420, clientY: 400 })
      // Cadre 0,1–0,9 sur 1000 px, 10 colonnes de 80 px, colonne 1 à droite : x = 420 → colonne 7.
      expect(onColumn).toHaveBeenLastCalledWith(7)
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 5, clientY: 400 })
      expect(onColumn).toHaveBeenLastCalledWith(10)
      fireEvent.pointerUp(handle, { pointerId: 1 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 800, clientY: 400 })
      expect(onColumn).toHaveBeenCalledTimes(2)
    })

    it('ne laisse pas le toucher de la poignée déplacer la page', () => {
      const parentDown = vi.fn()
      render(
        <div className="notes-page" onPointerDown={parentDown}>
          <GridOverlay {...grid} mode="track" row={1} column={3} onColumn={vi.fn()} />
        </div>,
      )
      fireEvent.pointerDown(screen.getByRole('slider', { name: 'Marqueur de colonne' }), { pointerId: 1, clientX: 660, clientY: 400 })
      expect(parentDown).not.toHaveBeenCalled()
    })

    it('avance et recule aussi au clavier, sans sortir de la grille', async () => {
      const user = userEvent.setup()
      const { onColumn } = track(vi.fn(), 3)
      screen.getByRole('slider', { name: 'Marqueur de colonne' }).focus()
      await user.keyboard('{ArrowLeft}')
      expect(onColumn).toHaveBeenLastCalledWith(4)
      await user.keyboard('{ArrowRight}')
      expect(onColumn).toHaveBeenLastCalledWith(2)
    })

    it('n’existe pas sans demande (grille vue sans pouvoir la régler)', () => {
      renderInPage(<GridOverlay {...grid} mode="track" row={1} column={3} />)
      expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    })
  })

  describe('coloriage (mode paint)', () => {
    const marks = Object.fromEntries([3, 4, 5, 6, 7].map((column) => [`2,${column}`, MARK_COLORS[0]]))

    it('montre les cases colorées, leurs nombres et les numéros, sans rang surligné ni trait de colonne', () => {
      const { container } = renderInPage(<GridOverlay {...grid} mode="paint" marks={marks} showRuns numbered />)
      expect(container.querySelectorAll('.grid-mark')).toHaveLength(5)
      expect(container.querySelector('.grid-run')).toHaveTextContent('5')
      expect(container.querySelectorAll('.grid-row-number').length).toBeGreaterThan(0)
      expect(container.querySelector('.grid-band')).not.toBeInTheDocument()
      expect(container.querySelector('.grid-column')).not.toBeInTheDocument()
      expect(container.querySelector('.grid-lines')).toBeInTheDocument()
    })

    it('cache les nombres quand on ne les demande pas', () => {
      const { container } = renderInPage(<GridOverlay {...grid} mode="paint" marks={marks} />)
      expect(container.querySelector('.grid-run')).not.toBeInTheDocument()
    })
  })

  describe('aimantation des coins', () => {
    const lines = { vertical: [0.3, 0.7], horizontal: [0.25, 0.5] }
    const drag = (container: HTMLElement, x: number, y: number) => {
      const page = container.querySelector<HTMLElement>('.notes-page') as HTMLElement
      page.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) })
      const handle = screen.getByRole('button', { name: 'Coin haut gauche du cadre' })
      fireEvent.pointerDown(handle, { pointerId: 1 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: x, clientY: y })
    }

    it('colle le coin au filet voisin quand on le lâche à moins de 24 px', () => {
      const onCorner = vi.fn()
      const { container } = renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} lines={lines} />)
      drag(container, 400 * 0.3 + 10, 300 * 0.25 - 8)
      expect(onCorner).toHaveBeenLastCalledWith('topLeft', 0.3, 0.25)
    })

    it('laisse le coin libre quand aucun filet n’est à portée', () => {
      const onCorner = vi.fn()
      const { container } = renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} lines={lines} />)
      drag(container, 200, 112.5)
      const [, x, y] = onCorner.mock.lastCall as [string, number, number]
      expect(x).toBeCloseTo(0.5, 3)
      expect(y).toBeCloseTo(0.375, 3)
    })

    it('ne colle pas les coups de flèche : ils servent à régler au pixel près', () => {
      const onCorner = vi.fn()
      renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} lines={{ vertical: [0.102], horizontal: [0.2] }} />)
      fireEvent.keyDown(screen.getByRole('button', { name: 'Coin haut gauche du cadre' }), { key: 'ArrowRight' })
      expect(onCorner).toHaveBeenLastCalledWith('topLeft', 0.1 + 0.005, 0.2)
    })
  })
})
