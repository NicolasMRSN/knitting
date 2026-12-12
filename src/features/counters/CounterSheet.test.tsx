import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeManualCounter, makeRuleCounter, type Counter } from '../../domain/counters'
import { CounterSheet } from './CounterSheet'

const manual: Counter = { ...makeManualCounter({ id: 'm', name: 'Torsades', startRow: 1 }), value: 3 }
const rule = makeRuleCounter({ id: 'r', name: 'Diminuer', every: 6, times: 5, startRow: 1 })

function setup(counter: Counter = manual) {
  const onEvent = vi.fn()
  const onClose = vi.fn()
  const user = userEvent.setup()
  render(<CounterSheet counter={counter} onEvent={onEvent} onClose={onClose} />)
  return { onEvent, onClose, user }
}

describe('<CounterSheet />', () => {
  it('montre le nom et la nature du compteur', () => {
    setup(rule)
    expect(screen.getByRole('dialog', { name: 'Compteur : Diminuer' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Diminuer')
    expect(screen.getByText('Rappel tous les 6 rangs, 5 fois')).toBeInTheDocument()
  })

  it('renomme puis ferme', async () => {
    const { onEvent, onClose, user } = setup()
    const name = screen.getByRole('textbox', { name: 'Nom' })
    await user.clear(name)
    await user.type(name, 'Grosses torsades')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onEvent).toHaveBeenCalledExactlyOnceWith({ type: 'RENAME_COUNTER', id: 'm', name: 'Grosses torsades' })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it("n'envoie rien quand le nom n'a pas changé", async () => {
    const { onEvent, onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onEvent).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('remet à zéro puis ferme', async () => {
    const { onEvent, onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: /Remettre à zéro/ }))
    expect(onEvent).toHaveBeenCalledExactlyOnceWith({ type: 'RESET', id: 'm' })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('supprime en deux taps : le premier demande confirmation', async () => {
    const { onEvent, onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: /Supprimer/ }))
    expect(onEvent).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Confirmer la suppression/ }))
    expect(onEvent).toHaveBeenCalledExactlyOnceWith({ type: 'REMOVE_COUNTER', id: 'm' })
    expect(onClose).toHaveBeenCalledOnce()
  })

  describe('liens et rangs comptés', () => {
    const linkedManual: Counter = { ...manual, link: '1' }
    const linkedRule: Counter = { ...rule, link: '1' }
    const other = makeManualCounter({ id: 'o', name: 'Augmentations', startRow: 1 })
    const grids = [{ id: 'g2', name: 'Jambe' }]

    function open(counter: Counter) {
      const onEvent = vi.fn()
      const user = userEvent.setup()
      render(<CounterSheet counter={counter} others={[linkedRule, other]} grids={grids} onEvent={onEvent} onClose={vi.fn()} />)
      return { onEvent, user }
    }

    it('coche les compteurs qui avancent en même temps, et lie ou délie aussitôt', async () => {
      const { onEvent, user } = open(linkedManual)
      const boxes = screen.getByRole('group', { name: 'Avance en même temps que' })
      expect(within(boxes).getByRole('checkbox', { name: 'Diminuer' })).toBeChecked()
      await user.click(within(boxes).getByRole('checkbox', { name: 'Augmentations' }))
      expect(onEvent).toHaveBeenLastCalledWith({ type: 'LINK_COUNTERS', id: 'm', other: 'o', linked: true })
      await user.click(within(boxes).getByRole('checkbox', { name: 'Diminuer' }))
      expect(onEvent).toHaveBeenLastCalledWith({ type: 'LINK_COUNTERS', id: 'm', other: 'r', linked: false })
    })

    it('choisit la grille dont le compteur compte les rangs, ou tout le projet', async () => {
      const { onEvent, user } = open(rule)
      const select = screen.getByRole('combobox', { name: 'Compte les rangs de' })
      expect(select).toHaveValue('')
      await user.selectOptions(select, 'Jambe')
      expect(onEvent).toHaveBeenLastCalledWith({ type: 'SET_COUNTER_GRID', id: 'r', gridId: 'g2' })
    })

    it('un compteur manuel ne compte pas de rangs : pas de choix de grille', () => {
      open(manual)
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    })
  })

  it('Fermer ne supprime rien, même après un premier tap sur Supprimer', async () => {
    const { onEvent, onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: /Supprimer/ }))
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onEvent).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledOnce()
  })
})
