import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RowActions } from './RowActions'

function setup(props: Partial<Parameters<typeof RowActions>[0]> = {}) {
  const onPrevious = vi.fn()
  const onNext = vi.fn()
  const user = userEvent.setup()
  render(<RowActions canGoBack canGoOn onPrevious={onPrevious} onNext={onNext} {...props} />)
  return { user, onPrevious, onNext }
}

describe('<RowActions />', () => {
  it('recule et avance d’un rang', async () => {
    const { user, onPrevious, onNext } = setup()
    await user.click(screen.getByRole('button', { name: 'Rang précédent' }))
    await user.click(screen.getByRole('button', { name: 'Rang suivant ＋' }))
    expect(onPrevious).toHaveBeenCalledOnce()
    expect(onNext).toHaveBeenCalledOnce()
  })

  it('ne sort pas des rangs : boutons grisés aux deux bouts', () => {
    setup({ canGoBack: false, canGoOn: false })
    expect(screen.getByRole('button', { name: 'Rang précédent' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Rang suivant ＋' })).toBeDisabled()
  })

  it('dit sur « Rang suivant » où l’on en est dans la grille', () => {
    setup({ grid: { name: 'Devant', rows: 8, done: 2 } })
    expect(screen.getByRole('button', { name: /Rang suivant/ })).toHaveTextContent('Devant : rang 3 / 8 · 2 tricotés')
  })

  it('sans grille à l’écran : ni ▶ ni ◀', () => {
    setup()
    expect(screen.queryByRole('button', { name: /Colonne/ })).not.toBeInTheDocument()
  })

  it('avec la grille : ▶ ◀ déplacent la colonne, annoncée aux lecteurs d’écran', async () => {
    const onColumn = vi.fn()
    const { user } = setup({ column: { column: 4, columns: 10, onColumn } })
    expect(screen.getByRole('status', { name: 'Colonne en cours' })).toHaveTextContent('Colonne 4 / 10')
    await user.click(screen.getByRole('button', { name: 'Colonne suivante (vers la gauche)' }))
    expect(onColumn).toHaveBeenLastCalledWith(5)
    await user.click(screen.getByRole('button', { name: 'Colonne précédente (vers la droite)' }))
    expect(onColumn).toHaveBeenLastCalledWith(3)
  })

  it('aux deux bords de la grille, la flèche est grisée', () => {
    setup({ column: { column: 1, columns: 1, onColumn: vi.fn() } })
    expect(screen.getByRole('button', { name: 'Colonne précédente (vers la droite)' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Colonne suivante (vers la gauche)' })).toBeDisabled()
  })
})
