import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_PROPOSAL } from '../../domain/pagegrid'
import { GridBar } from './GridBar'
import type { GridSetup, GridSetupApi } from './useGridSetup'

const proposal = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 10, rows: 8 }

function setup(state: GridSetup | null, tracking: { column: number; columns: number; onColumn: (column: number) => void } | null = null) {
  const api = { cancel: vi.fn(), correct: vi.fn(), dismiss: vi.fn(), detectGrid: vi.fn(), setCounts: vi.fn(), save: vi.fn(), remove: vi.fn() } satisfies Partial<GridSetupApi>
  const user = userEvent.setup()
  render(<GridBar setup={state} api={api} tracking={tracking} />)
  return { user, api }
}

describe('<GridBar />', () => {
  it('ne montre rien quand il n’y a ni ajout ni grille à suivre', () => {
    const { container } = render(<GridBar setup={null} api={{ cancel: vi.fn(), correct: vi.fn(), dismiss: vi.fn(), detectGrid: vi.fn(), setCounts: vi.fn(), save: vi.fn(), remove: vi.fn() }} tracking={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('annonce la recherche, et permet de l’abandonner', async () => {
    const { user, api } = setup({ phase: 'detecting' })
    expect(screen.getByRole('status')).toHaveTextContent('Recherche de la grille')
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(api.cancel).toHaveBeenCalledOnce()
  })

  const back = { phase: 'manual', proposal, notice: null, editingId: null } as const

  it('présente la proposition : ignorer, ajuster ou utiliser', async () => {
    const { user, api } = setup({ phase: 'proposal', proposal, back })
    expect(screen.getByText('Proposition')).toBeInTheDocument()
    expect(screen.getByText('10 colonnes × 8 rangs')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ignorer' }))
    await user.click(screen.getByRole('button', { name: 'Ajuster' }))
    await user.click(screen.getByRole('button', { name: 'Utiliser' }))
    expect(api.dismiss).toHaveBeenCalledOnce()
    expect(api.correct).toHaveBeenCalledOnce()
    expect(api.save).toHaveBeenCalledOnce()
  })

  it('au réglage : un bouton pour reconnaître la grille, et on peut enregistrer sans', async () => {
    const { user, api } = setup(back)
    await user.click(screen.getByRole('button', { name: /Reconnaître la grille/ }))
    expect(api.detectGrid).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Utiliser cette grille' }))
    expect(api.save).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(api.cancel).toHaveBeenCalledOnce()
  })

  it('règle les colonnes et les rangs avec des boutons −/＋', async () => {
    const { user, api } = setup(back)
    expect(screen.getByRole('spinbutton', { name: 'Colonnes' })).toHaveValue(10)
    expect(screen.getByRole('spinbutton', { name: 'Rangs' })).toHaveValue(8)
    await user.click(screen.getByRole('button', { name: 'Moins de colonnes' }))
    expect(api.setCounts).toHaveBeenLastCalledWith(9, 8)
    await user.click(screen.getByRole('button', { name: 'Plus de colonnes' }))
    expect(api.setCounts).toHaveBeenLastCalledWith(11, 8)
    await user.click(screen.getByRole('button', { name: 'Moins de rangs' }))
    expect(api.setCounts).toHaveBeenLastCalledWith(10, 7)
    await user.click(screen.getByRole('button', { name: 'Plus de rangs' }))
    expect(api.setCounts).toHaveBeenLastCalledWith(10, 9)
  })

  it('accepte le nombre de colonnes et de rangs tapé au clavier', async () => {
    const { user, api } = setup(back)
    const columns = screen.getByRole('spinbutton', { name: 'Colonnes' })
    await user.clear(columns)
    expect(api.setCounts).not.toHaveBeenCalled()
    await user.type(columns, '12')
    expect(api.setCounts).toHaveBeenLastCalledWith(12, 8)
    const rows = screen.getByRole('spinbutton', { name: 'Rangs' })
    await user.clear(rows)
    await user.type(rows, '6')
    expect(api.setCounts).toHaveBeenLastCalledWith(10, 6)
  })

  it('ignore ce qui n’est pas un nombre entier de 1 ou plus', async () => {
    const { user, api } = setup(back)
    const columns = screen.getByRole('spinbutton', { name: 'Colonnes' })
    await user.clear(columns)
    await user.type(columns, '0')
    await user.type(columns, '.5')
    expect(api.setCounts).not.toHaveBeenCalled()
  })

  it('redonne la valeur de la grille quand on quitte un champ laissé vide', async () => {
    const { user } = setup(back)
    const columns = screen.getByRole('spinbutton', { name: 'Colonnes' })
    await user.clear(columns)
    await user.tab()
    expect(columns).toHaveValue(10)
  })

  it('dit pourquoi on règle à la main, et ne propose de retirer que la grille déjà enregistrée', () => {
    setup({ phase: 'manual', proposal: DEFAULT_PROPOSAL, notice: 'Aucune grille trouvée : placez le cadre à la main.', editingId: null })
    expect(screen.getByText(/Aucune grille trouvée/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retirer la grille' })).not.toBeInTheDocument()
  })

  it('retire la grille enregistrée en deux appuis', async () => {
    const { user, api } = setup({ phase: 'manual', proposal, notice: null, editingId: 'g1' })
    await user.click(screen.getByRole('button', { name: 'Retirer la grille' }))
    expect(api.remove).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer la grille' }))
    expect(api.remove).toHaveBeenCalledOnce()
  })

  it('en suivi : la colonne marquée, avec des boutons pour la déplacer vers la gauche ou la droite', async () => {
    const onColumn = vi.fn()
    const { user } = setup(null, { column: 4, columns: 10, onColumn })
    expect(screen.getByRole('status', { name: 'Colonne en cours' })).toHaveTextContent('Colonne 4 / 10')
    await user.click(screen.getByRole('button', { name: 'Colonne suivante (vers la gauche)' }))
    expect(onColumn).toHaveBeenLastCalledWith(5)
    await user.click(screen.getByRole('button', { name: 'Colonne précédente (vers la droite)' }))
    expect(onColumn).toHaveBeenLastCalledWith(3)
  })
})
