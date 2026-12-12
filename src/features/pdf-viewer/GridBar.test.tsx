import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_PROPOSAL } from '../../domain/pagegrid'
import { GridBar } from './GridBar'
import type { GridSetup, GridSetupApi } from './useGridSetup'

const proposal = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 10, rows: 8 }

function setup(state: GridSetup | null, tracking: { column: number; columns: number; onColumn: (column: number) => void } | null = null) {
  const api = { cancel: vi.fn(), detectGrid: vi.fn(), setCounts: vi.fn(), selectLine: vi.fn(), addLine: vi.fn(), removeLine: vi.fn(), save: vi.fn(), remove: vi.fn(), setCorrecting: vi.fn() } satisfies Partial<GridSetupApi>
  const user = userEvent.setup()
  render(<GridBar setup={state} api={api} tracking={tracking} />)
  return { user, api }
}

describe('<GridBar />', () => {
  it('ne montre rien quand il n’y a ni ajout ni grille à suivre', () => {
    const { container } = render(<GridBar setup={null} api={{ cancel: vi.fn(), detectGrid: vi.fn(), setCounts: vi.fn(), selectLine: vi.fn(), addLine: vi.fn(), removeLine: vi.fn(), save: vi.fn(), remove: vi.fn(), setCorrecting: vi.fn() }} tracking={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('annonce la recherche, et permet de l’abandonner', async () => {
    const { user, api } = setup({ phase: 'detecting' })
    expect(screen.getByRole('status')).toHaveTextContent('Recherche de la grille')
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(api.cancel).toHaveBeenCalledOnce()
  })

  const back = { phase: 'manual', proposal, notice: null, editingId: null, lines: { vertical: [], horizontal: [] }, axis: 'column', line: 1 } as const

  const correcting = { ...back, correcting: true } as const

  it('au réglage : un bouton pour chercher de nouveau la grille, et on peut enregistrer sans', async () => {
    const { user, api } = setup(back)
    await user.click(screen.getByRole('button', { name: /Chercher à nouveau/ }))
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
    setup({ phase: 'manual', proposal: DEFAULT_PROPOSAL, notice: 'Aucune grille trouvée : placez le cadre à la main.', editingId: null, lines: { vertical: [], horizontal: [] }, axis: 'column', line: 1 })
    expect(screen.getByText(/Aucune grille trouvée/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retirer la grille' })).not.toBeInTheDocument()
  })

  it('retire la grille enregistrée en deux appuis', async () => {
    const { user, api } = setup({ phase: 'manual', proposal, notice: null, editingId: 'g1', lines: { vertical: [], horizontal: [] }, axis: 'column', line: 1 })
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

  describe('la correction d’une ligne s’ouvre à la demande (retour QA du 12 déc.)', () => {
    it('fermée d’emblée : un bouton la propose, sans légende ni réglage de ligne', async () => {
      const { user, api } = setup(back)
      expect(screen.queryByRole('status', { name: 'Ligne en cours' })).not.toBeInTheDocument()
      expect(screen.queryByText(/Ligne bleue/)).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Corriger une ligne mal placée' }))
      expect(api.setCorrecting).toHaveBeenCalledWith(true)
    })

    it('ouverte : une légende dit à quoi sert la ligne bleue, et on peut la refermer', async () => {
      const { user, api } = setup(correcting)
      expect(screen.getByText('Ligne bleue : la ligne que vous corrigez.')).toBeInTheDocument()
      expect(screen.getByText(/Glissez sa pastille/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Corriger une ligne mal placée' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Fermer la correction' }))
      expect(api.setCorrecting).toHaveBeenCalledWith(false)
    })
  })

  describe('les lignes une à une', () => {
    it('dit quelle ligne on règle, et passe à la suivante ou à la précédente', async () => {
      const { user, api } = setup({ ...correcting, line: 4 })
      expect(screen.getByRole('status', { name: 'Ligne en cours' })).toHaveTextContent('Ligne 4 / 9')
      await user.click(screen.getByRole('button', { name: 'Ligne suivante' }))
      expect(api.selectLine).toHaveBeenLastCalledWith('column', 5)
      await user.click(screen.getByRole('button', { name: 'Ligne précédente' }))
      expect(api.selectLine).toHaveBeenLastCalledWith('column', 3)
    })

    it('passe des lignes de colonnes aux lignes de rangs', async () => {
      const { user, api } = setup({ ...correcting, line: 4 })
      expect(screen.getByRole('button', { name: 'Colonnes' })).toHaveAttribute('aria-pressed', 'true')
      await user.click(screen.getByRole('button', { name: 'Rangs' }))
      expect(api.selectLine).toHaveBeenLastCalledWith('row', 4)
    })

    it('côté rangs : ligne x / 7, et le bouton coupe un rang', async () => {
      const { user, api } = setup({ ...correcting, axis: 'row', line: 2 })
      expect(screen.getByRole('status', { name: 'Ligne en cours' })).toHaveTextContent('Ligne 2 / 7')
      expect(screen.getByRole('button', { name: 'Rangs' })).toHaveAttribute('aria-pressed', 'true')
      await user.click(screen.getByRole('button', { name: 'Ajouter un rang ici' }))
      expect(api.addLine).toHaveBeenCalledOnce()
    })

    it('coupe une colonne en deux ou fusionne deux colonnes', async () => {
      const { user, api } = setup(correcting)
      await user.click(screen.getByRole('button', { name: 'Ajouter une colonne ici' }))
      expect(api.addLine).toHaveBeenCalledOnce()
      await user.click(screen.getByRole('button', { name: 'Retirer cette ligne' }))
      expect(api.removeLine).toHaveBeenCalledOnce()
    })

    it('aux deux bouts, ne sort pas des lignes', () => {
      setup({ ...correcting, line: 1 })
      expect(screen.getByRole('button', { name: 'Ligne précédente' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Ligne suivante' })).toBeEnabled()
    })

    it('sans ligne entre les cases : rien à déplacer ou à retirer, mais on peut encore couper', () => {
      setup({ ...correcting, proposal: { ...proposal, columns: 1 }, line: 0 })
      expect(screen.getByRole('status', { name: 'Ligne en cours' })).toHaveTextContent('Aucune ligne')
      expect(screen.getByRole('button', { name: 'Ligne suivante' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Retirer cette ligne' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Ajouter une colonne ici' })).toBeEnabled()
    })
  })
})
