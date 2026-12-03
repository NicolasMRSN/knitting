import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { Tracker } from './Tracker'

describe('<Tracker />', () => {
  it('starts on row 1 and cannot go back', () => {
    render(<Tracker />)
    expect(screen.getByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rang précédent' })).toBeDisabled()
  })

  it('shows the chart with the current column and lets the keyboard move it', async () => {
    const user = userEvent.setup()
    render(<Tracker />)
    const slider = screen.getByRole('slider', { name: 'Colonne en cours' })
    expect(slider).toHaveAttribute('aria-valuenow', '1')
    slider.focus()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(slider).toHaveAttribute('aria-valuenow', '3')
  })

  it('cycles the row marker mode: band, inverted, none', async () => {
    const user = userEvent.setup()
    render(<Tracker />)
    await user.click(screen.getByRole('button', { name: /Marqueur de rang : bande/ }))
    await user.click(screen.getByRole('button', { name: /Marqueur de rang : inversé/ }))
    await user.click(screen.getByRole('button', { name: /Marqueur de rang : aucun/ }))
    expect(screen.getByRole('button', { name: /Marqueur de rang : bande/ })).toBeInTheDocument()
  })

  it('moves to the next row and back', async () => {
    const user = userEvent.setup()
    render(<Tracker />)
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    expect(screen.getByRole('heading', { name: /Rang 2/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Rang précédent' }))
    expect(screen.getByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
  })
})
