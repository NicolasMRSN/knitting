import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MARK_COLORS } from '../../domain/pagegrid'
import { GridPaintPanel } from './GridPaintPanel'

const [orange, green] = MARK_COLORS

const talon = { id: 'g1', name: 'Talon' }
const pied = { id: 'g2', name: 'Pied' }

function setup(props: { color?: string; marks?: Record<string, string>; showRuns?: boolean; grids?: readonly { id: string; name: string }[]; gridId?: string } = {}) {
  const callbacks = { onGrid: vi.fn(), onColor: vi.fn(), onToggleRuns: vi.fn(), onClear: vi.fn(), onClose: vi.fn() }
  const user = userEvent.setup()
  render(<GridPaintPanel grids={props.grids ?? [talon]} gridId={props.gridId ?? 'g1'} color={props.color ?? orange} marks={props.marks} showRuns={props.showRuns ?? true} {...callbacks} />)
  return { user, ...callbacks }
}

describe('<GridPaintPanel />', () => {
  it('propose toutes les grilles du patron : on colore celle qu’on choisit', async () => {
    const { user, onGrid } = setup({ grids: [talon, pied] })
    const group = screen.getByRole('group', { name: 'Grille à colorier' })
    expect(within(group).getByRole('button', { name: 'Talon' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(group).getByRole('button', { name: 'Pied' })).toHaveAttribute('aria-pressed', 'false')
    await user.click(within(group).getByRole('button', { name: 'Pied' }))
    expect(onGrid).toHaveBeenCalledWith('g2')
  })

  it('n’a pas de choix à proposer quand il n’y a qu’une grille', () => {
    setup()
    expect(screen.queryByRole('group', { name: 'Grille à colorier' })).not.toBeInTheDocument()
  })

  it('le geste est expliqué pour la grille choisie', () => {
    setup({ grids: [talon, pied], gridId: 'g2' })
    expect(screen.getByRole('status')).toHaveTextContent('touchez une case de « Pied »')
  })

  it('propose les couleurs de la palette, celle qui sert signalée', async () => {
    const { user, onColor } = setup()
    const group = screen.getByRole('group', { name: 'Couleurs' })
    expect(group.querySelectorAll('button')).toHaveLength(MARK_COLORS.length)
    expect(screen.getByRole('button', { name: 'Couleur Orange' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Couleur Vert sapin' }))
    expect(onColor).toHaveBeenCalledWith(green)
  })

  it('explique le geste : toucher une case la colore, la retoucher l’enlève', () => {
    setup()
    expect(screen.getByRole('status')).toHaveTextContent('Orange : touchez une case de « Talon » pour la colorer, retouchez-la pour l’enlever.')
  })

  it('une case à cocher montre ou cache le nombre des suites de plus de 3', async () => {
    const { user, onToggleRuns } = setup({ showRuns: true })
    const box = screen.getByRole('checkbox', { name: /nombre de cases sur les suites de plus de 3/ })
    expect(box).toBeChecked()
    await user.click(box)
    expect(onToggleRuns).toHaveBeenCalledWith(false)
  })

  it('efface les cases de la couleur choisie, et seulement quand il y en a', async () => {
    const { user, onClear } = setup({ marks: { '1,1': orange as string, '1,2': orange as string, '2,1': green as string } })
    const clear = screen.getByRole('button', { name: 'Tout effacer (Orange)' })
    expect(clear).toBeEnabled()
    expect(screen.getByRole('status')).toHaveTextContent('2 cases')
    await user.click(clear)
    expect(onClear).toHaveBeenCalledWith(orange)
  })

  it('n’efface rien quand la couleur n’est pas utilisée', () => {
    setup({ marks: { '2,1': green as string } })
    expect(screen.getByRole('button', { name: 'Tout effacer (Orange)' })).toBeDisabled()
  })

  it('se referme avec « Terminer »', async () => {
    const { user, onClose } = setup()
    await user.click(screen.getByRole('button', { name: 'Terminer' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
