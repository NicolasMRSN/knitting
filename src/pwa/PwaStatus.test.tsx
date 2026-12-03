import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PwaStatus } from './PwaStatus'

const idle = { offlineReady: false, needRefresh: false, update: vi.fn(), dismiss: vi.fn() }

describe('<PwaStatus />', () => {
  it("n'affiche rien tant qu'il n'y a rien à dire", () => {
    const { container } = render(<PwaStatus {...idle} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('annonce que l\'application fonctionne hors ligne, et se ferme', async () => {
    const dismiss = vi.fn()
    render(<PwaStatus {...idle} offlineReady dismiss={dismiss} />)
    expect(screen.getByRole('status')).toHaveTextContent(/sans connexion/)
    expect(screen.queryByRole('button', { name: 'Mettre à jour' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(dismiss).toHaveBeenCalledOnce()
  })

  it("propose la mise à jour sans l'imposer", async () => {
    const update = vi.fn()
    const dismiss = vi.fn()
    render(<PwaStatus {...idle} needRefresh update={update} dismiss={dismiss} />)
    expect(screen.getByRole('status')).toHaveTextContent(/nouvelle version/)
    await userEvent.click(screen.getByRole('button', { name: 'Plus tard' }))
    expect(dismiss).toHaveBeenCalledOnce()
    expect(update).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Mettre à jour' }))
    expect(update).toHaveBeenCalledOnce()
  })
})
