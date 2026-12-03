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

  it('moves to the next row and back', async () => {
    const user = userEvent.setup()
    render(<Tracker />)
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    expect(screen.getByRole('heading', { name: /Rang 2/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Rang précédent' }))
    expect(screen.getByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
  })
})
