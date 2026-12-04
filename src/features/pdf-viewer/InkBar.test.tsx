import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { INK_COLORS } from '../../domain/documents'
import { InkBar, type InkSettings } from './InkBar'

const PEN: InkSettings = { tool: 'pen', size: 'medium', color: INK_COLORS[1] }

function setup(settings: InkSettings = PEN, over: { canUndo?: boolean; canClear?: boolean } = {}) {
  const onChange = vi.fn()
  const onUndo = vi.fn()
  const onClear = vi.fn()
  const onDone = vi.fn()
  const user = userEvent.setup()
  render(
    <InkBar
      settings={settings}
      canUndo={over.canUndo ?? true}
      canClear={over.canClear ?? true}
      onChange={onChange}
      onUndo={onUndo}
      onClear={onClear}
      onDone={onDone}
    />,
  )
  return { user, onChange, onUndo, onClear, onDone }
}

describe('InkBar', () => {
  it('indique l’outil et la couleur en cours', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Stylo' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Surligneur' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Gomme' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Rouge' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Noir' })).toHaveAttribute('aria-pressed', 'false')
  })

  it.each([
    ['Surligneur', { tool: 'highlighter' }],
    ['Gomme', { tool: 'eraser' }],
  ])('change d’outil : %s', async (name, expected) => {
    const { user, onChange } = setup()
    await user.click(screen.getByRole('button', { name }))
    expect(onChange).toHaveBeenCalledWith({ ...PEN, ...expected })
  })

  it('change de couleur, une couleur par bouton nommé', async () => {
    const { user, onChange } = setup()
    for (const name of ['Noir', 'Rouge', 'Bleu', 'Vert', 'Jaune']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Bleu' }))
    expect(onChange).toHaveBeenCalledWith({ ...PEN, color: INK_COLORS[2] })
  })

  it('propose de déplacer la page, outil sans couleur ni épaisseur', async () => {
    const { user, onChange } = setup()
    await user.click(screen.getByRole('button', { name: 'Déplacer la page' }))
    expect(onChange).toHaveBeenCalledWith({ ...PEN, tool: 'hand' })
  })

  it('désactive l’épaisseur et ne marque aucune couleur pour la main', () => {
    setup({ ...PEN, tool: 'hand' })
    expect(screen.getByRole('button', { name: /Épaisseur/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Rouge' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('choisir une couleur depuis la gomme revient au stylo', async () => {
    const { user, onChange } = setup({ ...PEN, tool: 'eraser' })
    await user.click(screen.getByRole('button', { name: 'Vert' }))
    expect(onChange).toHaveBeenCalledWith({ tool: 'pen', size: 'medium', color: INK_COLORS[3] })
  })

  it('fait tourner l’épaisseur et la nomme', async () => {
    const { user, onChange } = setup()
    await user.click(screen.getByRole('button', { name: /Épaisseur : moyen/ }))
    expect(onChange).toHaveBeenCalledWith({ ...PEN, size: 'thick' })
  })

  it('annule le dernier trait, sauf s’il n’y en a pas', async () => {
    const { user, onUndo } = setup()
    await user.click(screen.getByRole('button', { name: 'Annuler le dernier trait' }))
    expect(onUndo).toHaveBeenCalledOnce()
  })

  it('désactive « annuler » et « tout effacer » sur une page vierge', () => {
    setup(PEN, { canUndo: false, canClear: false })
    expect(screen.getByRole('button', { name: 'Annuler le dernier trait' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Tout effacer sur cette page' })).toBeDisabled()
  })

  it('efface toute la page en deux appuis : le premier demande confirmation', async () => {
    const { user, onClear } = setup()
    await user.click(screen.getByRole('button', { name: 'Tout effacer sur cette page' }))
    expect(onClear).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Sûr ? Tout effacer sur cette page' }))
    expect(onClear).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Tout effacer sur cette page' })).toBeInTheDocument()
  })

  it('désarme la confirmation quand on change d’outil', async () => {
    const { user, onClear } = setup()
    await user.click(screen.getByRole('button', { name: 'Tout effacer sur cette page' }))
    await user.click(screen.getByRole('button', { name: 'Gomme' }))
    expect(screen.queryByRole('button', { name: 'Sûr ? Tout effacer sur cette page' })).not.toBeInTheDocument()
    expect(onClear).not.toHaveBeenCalled()
  })

  it('termine le dessin', async () => {
    const { user, onDone } = setup()
    await user.click(screen.getByRole('button', { name: 'Terminer le dessin' }))
    expect(onDone).toHaveBeenCalledOnce()
  })

  it('désactive l’épaisseur pour la gomme, qui n’en a pas', () => {
    setup({ ...PEN, tool: 'eraser' })
    expect(screen.getByRole('button', { name: /Épaisseur/ })).toBeDisabled()
  })
})
