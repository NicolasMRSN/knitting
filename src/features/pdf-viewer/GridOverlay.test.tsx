import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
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
})
