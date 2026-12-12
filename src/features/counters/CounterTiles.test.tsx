import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeFollowCounter, makeManualCounter, makeRuleCounter, type Counter } from '../../domain/counters'
import { CounterTiles } from './CounterTiles'
import { reminderKey } from './describeCounter'

const manual: Counter = { ...makeManualCounter({ id: 'm', name: 'Torsades', startRow: 1 }), value: 3 }
const follow = makeFollowCounter({ id: 'f', name: 'Motif', every: 8, startRow: 1 })
const rule = makeRuleCounter({ id: 'r', name: 'Diminuer', every: 6, times: 5, startRow: 1 })

function setup(counters: readonly Counter[], row = 3, dismissed: ReadonlySet<string> = new Set()) {
  const onEvent = vi.fn()
  const onOpen = vi.fn()
  const user = userEvent.setup()
  render(<CounterTiles counters={counters} row={row} dismissed={dismissed} onEvent={onEvent} onOpen={onOpen} />)
  return { onEvent, onOpen, user }
}

describe('<CounterTiles />', () => {
  it('signale les compteurs liés d’un 🔗 et nomme la grille dont un compteur compte les rangs', () => {
    render(
      <CounterTiles
        counters={[{ ...manual, link: '1' }, { ...follow, link: '1' }, { ...rule, gridId: 'g2' }]}
        grids={[{ id: 'g2', name: 'Jambe' }]}
        row={3}
        dismissed={new Set()}
        onEvent={vi.fn()}
        onOpen={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /^Torsades, lié : 3\./ })).toHaveTextContent('🔗')
    expect(screen.getByRole('button', { name: /^Motif, lié :/ })).toHaveTextContent('🔗')
    // L'état d'abord : la tuile est étroite, c'est le nom de la grille qu'on peut couper.
    const decrease = screen.getByRole('button', { name: /^Diminuer : 0 sur 5, .+ · Jambe\./ })
    expect(decrease).toHaveTextContent('Jambe')
    expect(decrease).not.toHaveTextContent('🔗')
  })

  it('une règle que ce rang n’a pas fait avancer n’est pas « à faire »', () => {
    render(<CounterTiles counters={[rule]} row={7} dismissed={new Set()} advanced={() => false} onEvent={vi.fn()} onOpen={vi.fn()} />)
    expect(screen.getByRole('button', { name: /^Diminuer/ }).closest('.tile')).not.toHaveClass('due')
  })

  it("invite à créer un compteur quand il n'y en a aucun", () => {
    setup([])
    expect(screen.getByText(/Aucun compteur/)).toBeInTheDocument()
  })

  it("affiche chaque compteur avec sa valeur et sa ligne d'info", () => {
    setup([manual, follow, rule], 3)
    expect(screen.getByRole('button', { name: /^Torsades : 3\./ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Motif : 2 sur 8, ↻ rép\. 1\./ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Diminuer : 0 sur 5, → rang 7 \(dans 4\)\./ })).toBeInTheDocument()
  })

  it('tous les compteurs ont −, seul le compteur manuel a ＋', async () => {
    const { onEvent, user } = setup([manual, follow, rule])
    await user.click(screen.getByRole('button', { name: 'Ajouter 1 à Torsades' }))
    expect(onEvent).toHaveBeenLastCalledWith({ type: 'INCREMENT', id: 'm' })
    await user.click(screen.getByRole('button', { name: 'Retirer 1 à Torsades' }))
    expect(onEvent).toHaveBeenLastCalledWith({ type: 'DECREMENT', id: 'm' })
    expect(screen.queryByRole('button', { name: /Ajouter 1 à (Motif|Diminuer)/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retirer 1 à Motif' }))
    expect(onEvent).toHaveBeenLastCalledWith({ type: 'DECREMENT', id: 'f' })
    await user.click(screen.getByRole('button', { name: 'Retirer 1 à Diminuer' }))
    expect(onEvent).toHaveBeenLastCalledWith({ type: 'DECREMENT', id: 'r' })
    expect(screen.getAllByRole('button', { name: /Ajouter 1 à/ })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /Retirer 1 à/ })).toHaveLength(3)
  })

  it('ouvre la fiche en touchant la tuile, sans modifier la valeur', async () => {
    const { onEvent, onOpen, user } = setup([manual])
    await user.click(screen.getByRole('button', { name: /^Torsades : 3/ }))
    expect(onOpen).toHaveBeenCalledWith(manual)
    expect(onEvent).not.toHaveBeenCalled()
  })

  it('met en avant une règle qui tombe sur ce rang, sauf si elle est acquittée', () => {
    const { unmount } = render(
      <CounterTiles counters={[rule]} row={7} dismissed={new Set()} onEvent={vi.fn()} onOpen={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: /À FAIRE maintenant/ }).closest('.tile')).toHaveClass('due')
    unmount()
    render(
      <CounterTiles counters={[rule]} row={7} dismissed={new Set([reminderKey('r', 7)])} onEvent={vi.fn()} onOpen={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: /^Diminuer/ }).closest('.tile')).not.toHaveClass('due')
  })
})
