import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'

describe('<App />', () => {
  it('monte le suivi avec un projet prêt à tricoter', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
  })
})
