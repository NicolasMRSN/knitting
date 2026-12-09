import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createPageGrid, type PageGrid } from '../../domain/pagegrid'
import { GridChips } from './GridChips'

const box = { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }
const gridOf = (id: string, name: string): PageGrid => createPageGrid({ id, name, documentId: 'a', page: 2, box, columns: 10, rows: 8 })
const talon = gridOf('g1', 'Talon')
const pied = gridOf('g2', 'Pied')

function setup(props: { grids?: readonly PageGrid[]; activeId?: string; adding?: boolean; canAdd?: boolean; drawing?: boolean } = {}) {
  const callbacks = { onAdd: vi.fn(), onDraw: vi.fn(), onFollow: vi.fn(), onRename: vi.fn(), onEdit: vi.fn(), onRemove: vi.fn() }
  const user = userEvent.setup()
  render(<GridChips grids={props.grids ?? [talon, pied]} activeId={props.activeId ?? 'g1'} adding={props.adding ?? false} canAdd={props.canAdd ?? true} drawing={props.drawing ?? false} {...callbacks} />)
  return { user, ...callbacks }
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

  it('une autre grille se suit depuis sa fiche : « Suivre cette grille »', async () => {
    const { user, onFollow } = setup()
    await user.click(screen.getByRole('button', { name: 'Pied' }))
    const sheet = screen.getByRole('dialog', { name: 'Grille : Pied' })
    expect(within(sheet).getByLabelText('Nom')).toHaveValue('Pied')
    await user.click(within(sheet).getByRole('button', { name: 'Suivre cette grille' }))
    expect(onFollow).toHaveBeenCalledWith('g2')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('la grille déjà suivie ne propose pas de la suivre', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Talon · suivie' }))
    expect(screen.getByRole('button', { name: 'Suivre cette grille' })).toBeDisabled()
  })

  it('renomme une grille', async () => {
    const { user, onRename } = setup()
    await user.click(screen.getByRole('button', { name: 'Pied' }))
    const name = screen.getByLabelText('Nom')
    await user.clear(name)
    await user.type(name, 'Semelle')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onRename).toHaveBeenCalledWith('g2', 'Semelle')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ne renomme pas quand le nom est inchangé', async () => {
    const { user, onRename } = setup()
    await user.click(screen.getByRole('button', { name: 'Pied' }))
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onRename).not.toHaveBeenCalled()
  })

  it('règle le cadre de la grille', async () => {
    const { user, onEdit } = setup()
    await user.click(screen.getByRole('button', { name: 'Pied' }))
    await user.click(screen.getByRole('button', { name: 'Régler le cadre' }))
    expect(onEdit).toHaveBeenCalledWith('g2')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('retire une grille en deux appuis', async () => {
    const { user, onRemove } = setup()
    await user.click(screen.getByRole('button', { name: 'Pied' }))
    await user.click(screen.getByRole('button', { name: 'Retirer la grille' }))
    expect(onRemove).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer la grille' }))
    expect(onRemove).toHaveBeenCalledWith('g2')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('se ferme sans rien changer', async () => {
    const { user, onFollow, onRemove } = setup()
    await user.click(screen.getByRole('button', { name: 'Pied' }))
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onFollow).not.toHaveBeenCalled()
    expect(onRemove).not.toHaveBeenCalled()
  })

  it('« ✏️ Dessiner » lance le dessin sur la page entière, quand un PDF est ouvert', async () => {
    const { user, onDraw } = setup()
    await user.click(screen.getByRole('button', { name: 'Dessiner sur le PDF' }))
    expect(onDraw).toHaveBeenCalledOnce()
  })

  it('sans PDF, pendant l’ajout d’une grille ou le dessin : rien à lancer', () => {
    const { rerender } = render(<div />)
    rerender(<div />)
    setup({ canAdd: false })
    expect(screen.getByRole('button', { name: 'Dessiner sur le PDF' })).toBeDisabled()
  })

  it('pendant le dessin, les pastilles et « ＋ Grille » se mettent de côté', () => {
    setup({ drawing: true })
    expect(screen.getByRole('button', { name: 'Dessiner sur le PDF' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Pied' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Ajouter une grille' })).toBeDisabled()
  })

  it('« ＋ Grille » est là même sans aucune grille encore', () => {
    setup({ grids: [] })
    expect(screen.getByRole('button', { name: 'Ajouter une grille' })).toBeEnabled()
  })
})
