import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NewCounterSheet } from './NewCounterSheet'

function setup(currentRow = 12) {
  const onCreate = vi.fn()
  const onClose = vi.fn()
  const user = userEvent.setup()
  render(<NewCounterSheet currentRow={currentRow} onCreate={onCreate} onClose={onClose} />)
  return { onCreate, onClose, user }
}

describe('<NewCounterSheet />', () => {
  it("crée un compteur manuel qui compte à partir du rang en cours", async () => {
    const { onCreate, user } = setup(12)
    expect(screen.getByRole('radio', { name: /Quand j'appuie/ })).toBeChecked()
    await user.type(screen.getByRole('textbox', { name: 'Nom' }), 'Torsades')
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(onCreate).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      name: 'Torsades',
      kind: 'manual',
      startRow: 12,
      value: 0,
    })
  })

  it('donne un nom par défaut quand on n\'en saisit pas', async () => {
    const { onCreate, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(onCreate.mock.calls[0]?.[0]).toMatchObject({ name: 'Compteur' })
  })

  it('crée un compteur lié au rang, avec ou sans boucle', async () => {
    const { onCreate, user } = setup(5)
    await user.click(screen.getByRole('radio', { name: /Avec chaque rang/ }))
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(onCreate.mock.calls[0]?.[0]).toEqual({ id: expect.any(String), name: 'Compteur', kind: 'follow', startRow: 5 })

    await user.type(screen.getByRole('spinbutton', { name: /Boucle de/ }), '8')
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(onCreate.mock.calls[1]?.[0]).toMatchObject({ kind: 'follow', every: 8 })
  })

  it('crée une règle « tous les N rangs, K fois »', async () => {
    const { onCreate, user } = setup(3)
    await user.click(screen.getByRole('radio', { name: /Tous les N rangs/ }))
    await user.type(screen.getByRole('textbox', { name: 'Nom' }), 'Diminuer')
    const every = screen.getByRole('spinbutton', { name: /Tous les \(rangs\)/ })
    const times = screen.getByRole('spinbutton', { name: /Combien de fois/ })
    await user.clear(every)
    await user.type(every, '6')
    await user.clear(times)
    await user.type(times, '5')
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(onCreate).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      name: 'Diminuer',
      kind: 'rule',
      startRow: 3,
      every: 6,
      times: 5,
    })
  })

  it('refuse des nombres invalides avec un message clair, sans rien créer', async () => {
    const { onCreate, user } = setup()
    await user.click(screen.getByRole('radio', { name: /Tous les N rangs/ }))
    const every = screen.getByRole('spinbutton', { name: /Tous les \(rangs\)/ })
    await user.clear(every)
    await user.type(every, '0')
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/entre 1 et 999/)
    expect(onCreate).not.toHaveBeenCalled()

    await user.clear(every)
    await user.type(every, '4')
    const times = screen.getByRole('spinbutton', { name: /Combien de fois/ })
    await user.clear(times)
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/entre 1 et 999/)
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('annule sans rien créer', async () => {
    const { onCreate, onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(onCreate).not.toHaveBeenCalled()
  })
})
