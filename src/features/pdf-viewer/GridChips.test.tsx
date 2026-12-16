import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createPageGrid, type PageGrid } from '../../domain/pagegrid'
import { GridChips } from './GridChips'

const box = { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }
const gridOf = (id: string, name: string): PageGrid => createPageGrid({ id, name, documentId: 'a', page: 2, box, columns: 10, rows: 8 })
const talon = gridOf('g1', 'Talon')
const pied = gridOf('g2', 'Pied')

function setup(props: { grids?: readonly PageGrid[]; activeId?: string; adding?: boolean; canAdd?: boolean; pencil?: { active: boolean; disabled: boolean } } = {}) {
  const callbacks = { onAdd: vi.fn(), onFollow: vi.fn(), onRename: vi.fn(), onEdit: vi.fn(), onRemove: vi.fn(), onLink: vi.fn(), onDone: vi.fn() }
  const onToggle = vi.fn()
  const user = userEvent.setup()
  render(<GridChips grids={props.grids ?? [talon, pied]} activeId={props.activeId ?? 'g1'} adding={props.adding ?? false} canAdd={props.canAdd ?? true} {...(props.pencil ? { pencil: { ...props.pencil, onToggle } } : {})} {...callbacks} />)
  return { user, onToggle, ...callbacks }
}

describe('<GridChips />', () => {
  it('une pastille par grille, la suivie signalée, et « ＋ Grille » pour en ajouter une', async () => {
    const { user, onAdd } = setup()
    const group = screen.getByRole('group', { name: 'Grilles du patron' })
    expect(within(group).getByRole('button', { name: 'Talon · suivie' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(group).getByRole('button', { name: 'Pied' })).toHaveAttribute('aria-pressed', 'false')
    await user.click(within(group).getByRole('button', { name: /Ajouter une grille/ }))
    expect(onAdd).toHaveBeenCalledOnce()
  })

  it('le crayon suit « ＋ Grille », hors de la liste qui défile : il reste à l’écran quand les grilles sont nombreuses (retour QA)', async () => {
    const { user, onToggle } = setup({ pencil: { active: false, disabled: false } })
    const pencil = screen.getByRole('button', { name: 'Dessiner sur la grille' })
    const group = screen.getByRole('group', { name: 'Grilles du patron' })
    expect(group).not.toContainElement(pencil)
    const add = screen.getByRole('button', { name: 'Ajouter une grille' })
    expect(add.compareDocumentPosition(pencil) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(pencil).toHaveAttribute('aria-pressed', 'false')
    await user.click(pencil)
    expect(onToggle).toHaveBeenCalledOnce()
  })

  it('le crayon dit quand on dessine, et se grise tant que la grille n’est pas affichée', () => {
    setup({ pencil: { active: true, disabled: true } })
    expect(screen.getByRole('button', { name: 'Dessiner sur la grille' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Dessiner sur la grille' })).toBeDisabled()
  })

  it('sans grille à gribouiller, pas de crayon', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Dessiner sur la grille' })).not.toBeInTheDocument()
  })

  it('ne propose pas d’ajouter une grille tant qu’aucun PDF n’est ouvert', () => {
    setup({ canAdd: false })
    expect(screen.getByRole('button', { name: 'Ajouter une grille' })).toBeDisabled()
  })

  it('pendant l’ajout, « Nouvelle grille » est choisie et les autres pastilles se mettent de côté', () => {
    setup({ adding: true })
    expect(screen.getByRole('button', { name: 'Nouvelle grille' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Pied' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Ajouter une grille/ })).not.toBeInTheDocument()
  })

  it('toucher une autre grille la suit tout de suite, sans fiche ni confirmation', async () => {
    const { user, onFollow } = setup()
    await user.click(screen.getByRole('button', { name: 'Pied' }))
    expect(onFollow).toHaveBeenCalledWith('g2')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('toucher la grille suivie ouvre sa fiche, où « Suivre » est déjà fait', async () => {
    const { user, onFollow } = setup()
    await user.click(screen.getByRole('button', { name: 'Talon · suivie' }))
    const sheet = screen.getByRole('dialog', { name: 'Grille : Talon' })
    expect(within(sheet).getByLabelText('Nom')).toHaveValue('Talon')
    expect(within(sheet).getByRole('button', { name: 'Suivre cette grille' })).toBeDisabled()
    expect(onFollow).not.toHaveBeenCalled()
  })

  it('renomme la grille suivie', async () => {
    const { user, onRename } = setup()
    await user.click(screen.getByRole('button', { name: 'Talon · suivie' }))
    const name = screen.getByLabelText('Nom')
    await user.clear(name)
    await user.type(name, 'Semelle')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onRename).toHaveBeenCalledWith('g1', 'Semelle')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ne renomme pas quand le nom est inchangé', async () => {
    const { user, onRename } = setup()
    await user.click(screen.getByRole('button', { name: 'Talon · suivie' }))
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onRename).not.toHaveBeenCalled()
  })

  it('règle le cadre de la grille suivie', async () => {
    const { user, onEdit } = setup()
    await user.click(screen.getByRole('button', { name: 'Talon · suivie' }))
    await user.click(screen.getByRole('button', { name: 'Régler le cadre' }))
    expect(onEdit).toHaveBeenCalledWith('g1')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('retire la grille suivie en deux appuis', async () => {
    const { user, onRemove } = setup()
    await user.click(screen.getByRole('button', { name: 'Talon · suivie' }))
    await user.click(screen.getByRole('button', { name: 'Retirer la grille' }))
    expect(onRemove).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer la grille' }))
    expect(onRemove).toHaveBeenCalledWith('g1')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('se ferme sans rien changer', async () => {
    const { user, onFollow, onRemove } = setup()
    await user.click(screen.getByRole('button', { name: 'Talon · suivie' }))
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onFollow).not.toHaveBeenCalled()
    expect(onRemove).not.toHaveBeenCalled()
  })

  it('« ＋ Grille » est là même sans aucune grille encore', () => {
    setup({ grids: [] })
    expect(screen.getByRole('button', { name: 'Ajouter une grille' })).toBeEnabled()
  })

  describe('grilles tricotées sur les mêmes rangs (retour QA du 12 déc.)', () => {
    const linkedTalon = createPageGrid({ ...talon, link: '1' })
    const linkedPied = createPageGrid({ ...pied, link: '1' })
    const jambe = gridOf('g3', 'Jambe')

    it('signale les grilles liées d’un 🔗, dit aussi aux lecteurs d’écran', () => {
      setup({ grids: [linkedTalon, linkedPied, jambe] })
      expect(screen.getByRole('button', { name: /^Talon · suivie, liée/ })).toHaveTextContent('🔗')
      expect(screen.getByRole('button', { name: /^Pied, liée/ })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Jambe' })).not.toHaveTextContent('🔗')
    })

    it('la fiche propose les autres grilles à cocher, les liées déjà cochées', async () => {
      const { user, onLink } = setup({ grids: [linkedTalon, linkedPied, jambe] })
      await user.click(screen.getByRole('button', { name: /^Talon/ }))
      const boxes = screen.getByRole('group', { name: 'Se tricote sur les mêmes rangs que' })
      expect(within(boxes).getByRole('checkbox', { name: 'Pied' })).toBeChecked()
      expect(within(boxes).getByRole('checkbox', { name: 'Jambe' })).not.toBeChecked()
      await user.click(within(boxes).getByRole('checkbox', { name: 'Jambe' }))
      expect(onLink).toHaveBeenLastCalledWith('g1', 'g3', true)
      await user.click(within(boxes).getByRole('checkbox', { name: 'Pied' }))
      expect(onLink).toHaveBeenLastCalledWith('g1', 'g2', false)
    })

    it('une seule grille : rien à cocher', async () => {
      const { user } = setup({ grids: [talon] })
      await user.click(screen.getByRole('button', { name: /^Talon/ }))
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    })

    it('corrige la place dans la grille sans toucher au grand « Rang »', async () => {
      // 11 rangs tricotés sur 8 : au 4ᵉ rang de la grille.
      const { user, onDone } = setup({ grids: [createPageGrid({ ...talon, done: 11 })] })
      await user.click(screen.getByRole('button', { name: /^Talon/ }))
      expect(screen.getByRole('status', { name: 'Rang de la grille' })).toHaveTextContent('4')
      expect(screen.getByRole('status', { name: 'Rangs tricotés ici' })).toHaveTextContent('11')
      await user.click(screen.getByRole('button', { name: 'Rang de la grille : plus' }))
      expect(onDone).toHaveBeenLastCalledWith('g1', 12)
      await user.click(screen.getByRole('button', { name: 'Rang de la grille : moins' }))
      expect(onDone).toHaveBeenLastCalledWith('g1', 10)
      await user.click(screen.getByRole('button', { name: 'Rangs tricotés ici : moins' }))
      expect(onDone).toHaveBeenLastCalledWith('g1', 10)
    })

    it('ne sort pas de la grille : bornes au premier et au dernier rang, rien sous zéro', async () => {
      const { user } = setup({ grids: [talon] })
      await user.click(screen.getByRole('button', { name: /^Talon/ }))
      expect(screen.getByRole('button', { name: 'Rang de la grille : moins' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Rangs tricotés ici : moins' })).toBeDisabled()
    })
  })
})
