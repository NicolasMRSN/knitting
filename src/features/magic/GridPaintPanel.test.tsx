import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MARK_COLORS } from '../../domain/pagegrid'
import { GridPaintPanel } from './GridPaintPanel'
import type { SimilarState } from './useSimilarCells'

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

describe('<GridPaintPanel /> : cases semblables', () => {
  function similar(state: SimilarState, picked: string | null) {
    const actions = { onFind: vi.fn(), onTolerance: vi.fn(), onApply: vi.fn(), onCancel: vi.fn() }
    const user = userEvent.setup()
    render(
      <GridPaintPanel
        grids={[talon]}
        gridId="g1"
        color={orange}
        marks={undefined}
        showRuns
        onGrid={vi.fn()}
        onColor={vi.fn()}
        onToggleRuns={vi.fn()}
        onClear={vi.fn()}
        onClose={vi.fn()}
        similar={{ picked, state, ...actions }}
      />,
    )
    return { user, ...actions }
  }

  it('sans case choisie, rien à reconnaître', () => {
    similar({ phase: 'idle' }, null)
    expect(screen.queryByRole('button', { name: /Reconnaître les cases semblables/ })).not.toBeInTheDocument()
  })

  it('avec une case choisie : elle est nommée et on peut chercher les semblables', async () => {
    const { user, onFind } = similar({ phase: 'idle' }, '4,6')
    expect(screen.getByText(/rang 4, colonne 6/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Reconnaître les cases semblables/ }))
    expect(onFind).toHaveBeenCalledOnce()
  })

  it('annonce la comparaison en cours, qu’on peut abandonner', async () => {
    const { user, onCancel } = similar({ phase: 'searching' }, '4,6')
    expect(screen.getByText(/Comparaison des cases/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('montre la proposition : combien de cases, la tolérance, annuler ou colorier dans la couleur choisie', async () => {
    const { user, onTolerance, onApply, onCancel } = similar({ phase: 'proposal', cells: ['1,1', '2,2', '3,3'], tolerance: 0.4 }, '1,1')
    expect(screen.getByRole('status', { name: 'Cases trouvées' })).toHaveTextContent('3 cases trouvées')
    expect(screen.getByText(/pour l’ajouter ou la retirer/)).toBeInTheDocument()
    const slider = screen.getByRole('slider', { name: 'Tolérance' })
    expect(slider).toHaveValue('0.4')
    fireEvent.change(slider, { target: { value: '0.7' } })
    expect(onTolerance).toHaveBeenLastCalledWith(0.7)
    await user.click(screen.getByRole('button', { name: 'Colorier en orange' }))
    expect(onApply).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('une seule case trouvée : au singulier, et rien à colorier de plus quand il n’y en a aucune', () => {
    similar({ phase: 'proposal', cells: ['1,1'], tolerance: 0.4 }, '1,1')
    expect(screen.getByRole('status', { name: 'Cases trouvées' })).toHaveTextContent('1 case trouvée')
  })

  it('aucune case : on ne propose pas de colorier', () => {
    similar({ phase: 'proposal', cells: [], tolerance: 0.4 }, '1,1')
    expect(screen.getByRole('button', { name: 'Colorier en orange' })).toBeDisabled()
  })

  it('dit quand la page ne peut pas être comparée, et laisse réessayer', async () => {
    const { user, onFind } = similar({ phase: 'error' }, '4,6')
    expect(screen.getByRole('alert')).toHaveTextContent(/Impossible de comparer/)
    await user.click(screen.getByRole('button', { name: /Reconnaître les cases semblables/ }))
    expect(onFind).toHaveBeenCalledOnce()
  })
})
