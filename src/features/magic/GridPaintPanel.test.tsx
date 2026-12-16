import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MARK_COLORS } from '../../domain/pagegrid'
import { GridPaintPanel } from './GridPaintPanel'
import type { SimilarState } from './useSimilarCells'

const [orange, green] = MARK_COLORS

const talon = { id: 'g1', name: 'Talon' }
const pied = { id: 'g2', name: 'Pied' }

function setup(props: { color?: string; marks?: Record<string, string>; showRuns?: boolean; grids?: readonly { id: string; name: string }[]; gridId?: string; opacity?: number } = {}) {
  const callbacks = { onOpacity: vi.fn(), onGrid: vi.fn(), onColor: vi.fn(),onToggleRuns: vi.fn(), onClear: vi.fn(), onClose: vi.fn() }
  const user = userEvent.setup()
  render(<GridPaintPanel grids={props.grids ?? [talon]} gridId={props.gridId ?? 'g1'} color={props.color ?? orange} marks={props.marks} showRuns={props.showRuns ?? true} opacity={props.opacity ?? 100} {...callbacks} />)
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
    // La palette, plus « ＋ » pour une couleur au choix.
    expect(group.querySelectorAll('button')).toHaveLength(MARK_COLORS.length + 1)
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

  it('règle l’opacité de la couleur choisie, au bouton comme au curseur (retour QA)', async () => {
    const { user, onOpacity } = setup({ color: green as string, opacity: 50 })
    expect(screen.getByText('Opacité du marqueur vert sapin : 50 %')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Moins opaque' }))
    expect(onOpacity).toHaveBeenLastCalledWith(40)
    await user.click(screen.getByRole('button', { name: 'Plus opaque' }))
    expect(onOpacity).toHaveBeenLastCalledWith(60)
    fireEvent.change(screen.getByRole('slider', { name: /Opacité/ }), { target: { value: '80' } })
    expect(onOpacity).toHaveBeenLastCalledWith(80)
  })

  it.each([
    [20, 'Moins opaque'],
    [100, 'Plus opaque'],
  ])('à %i %%, ne va pas plus loin', (opacity, name) => {
    setup({ opacity })
    expect(screen.getByRole('button', { name })).toBeDisabled()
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

describe('<GridPaintPanel /> : couleur au choix (retour QA du 12 déc.)', () => {
  const more = () => screen.getByRole('button', { name: 'Autre couleur' })

  it('« ＋ » ouvre le nuancier et la saisie d’un code, fermés d’emblée', async () => {
    const { user } = setup()
    expect(more()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Code couleur')).not.toBeInTheDocument()
    await user.click(more())
    expect(more()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Nuancier')).toHaveAttribute('type', 'color')
    expect(screen.getByLabelText('Code couleur')).toHaveValue('#d9663f')
    await user.click(more())
    expect(screen.queryByLabelText('Code couleur')).not.toBeInTheDocument()
  })

  it('prend le code saisi, avec ou sans #, et referme', async () => {
    const { user, onColor } = setup()
    await user.click(more())
    await user.clear(screen.getByLabelText('Code couleur'))
    await user.type(screen.getByLabelText('Code couleur'), 'FF9EC4')
    await user.click(screen.getByRole('button', { name: 'Utiliser cette couleur' }))
    expect(onColor).toHaveBeenCalledWith('#ff9ec4')
    expect(screen.queryByLabelText('Code couleur')).not.toBeInTheDocument()
  })

  it('reporte la couleur du nuancier dans le code', async () => {
    const { user, onColor } = setup()
    await user.click(more())
    fireEvent.input(screen.getByLabelText('Nuancier'), { target: { value: '#112233' } })
    expect(screen.getByLabelText('Code couleur')).toHaveValue('#112233')
    await user.click(screen.getByRole('button', { name: 'Utiliser cette couleur' }))
    expect(onColor).toHaveBeenCalledWith('#112233')
  })

  it('dit quand le code n’en est pas un, sans rien changer, et se tait dès qu’il est corrigé', async () => {
    const { user, onColor } = setup()
    await user.click(more())
    await user.clear(screen.getByLabelText('Code couleur'))
    await user.type(screen.getByLabelText('Code couleur'), 'rose')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Utiliser cette couleur' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Code attendu : # suivi de 6 caractères (0–9, a–f).')
    expect(onColor).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText('Code couleur'))
    await user.type(screen.getByLabelText('Code couleur'), '#abcdef')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('repropose les couleurs au choix déjà posées sur la grille, et signale celle en cours', async () => {
    const { user, onColor } = setup({ color: '#ff9ec4', marks: { '1,1': '#101010', '1,2': orange as string } })
    const group = screen.getByRole('group', { name: 'Couleurs' })
    expect(group.querySelectorAll('button')).toHaveLength(MARK_COLORS.length + 3)
    expect(screen.getByRole('button', { name: 'Couleur #ff9ec4' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('#ff9ec4 : touchez une case')
    await user.click(screen.getByRole('button', { name: 'Couleur #101010' }))
    expect(onColor).toHaveBeenCalledWith('#101010')
  })
})

describe('<GridPaintPanel /> : cases semblables', () => {
  it('n’efface pas pendant une proposition : elle masquerait ce qui vient d’être effacé', () => {
    render(
      <GridPaintPanel
        grids={[talon]}
        gridId="g1"
        color={orange as string}
        marks={{ '1,1': orange as string }}
        showRuns
        opacity={100}
        onOpacity={vi.fn()}
        onGrid={vi.fn()}
        onColor={vi.fn()}
        onToggleRuns={vi.fn()}
        onClear={vi.fn()}
        onClose={vi.fn()}
        similar={{ picked: '1,1', state: { phase: 'proposal', cells: ['1,1', '2,2'], tolerance: 0.5 }, onFind: vi.fn(), onTolerance: vi.fn(), onApply: vi.fn(), onCancel: vi.fn() }}
      />,
    )
    expect(screen.getByRole('button', { name: 'Tout effacer (Orange)' })).toBeDisabled()
  })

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
        opacity={100}
        onOpacity={vi.fn()}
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
