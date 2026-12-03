import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Clip } from '../../domain/documents'
import { ClipSheet } from './ClipSheet'

const clip: Clip = {
  id: 'c1',
  documentId: 'd1',
  name: 'Torsades',
  page: 2,
  region: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 },
  createdAt: 1,
}

function setup(props: { clip?: Clip; suggestedName?: string } = {}) {
  const onSave = vi.fn()
  const onRemove = vi.fn()
  const onClose = vi.fn()
  const user = userEvent.setup()
  render(
    <ClipSheet
      {...(props.clip ? { clip: props.clip } : {})}
      suggestedName={props.suggestedName ?? 'Note 1'}
      onSave={onSave}
      {...(props.clip ? { onRemove } : {})}
      onClose={onClose}
    />,
  )
  return { onSave, onRemove, onClose, user }
}

describe('<ClipSheet /> — nouvelle capture', () => {
  it('propose un nom et explique ce qui sera enregistré', () => {
    setup({ suggestedName: 'Note 3' })
    expect(screen.getByRole('dialog', { name: 'Nouvelle note' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Note 3')
    expect(screen.getByText('La zone actuellement affichée sera enregistrée comme capture.')).toBeInTheDocument()
  })

  it('n’offre pas de suppression', () => {
    setup()
    expect(screen.queryByRole('button', { name: /Supprimer/ })).not.toBeInTheDocument()
  })

  it('enregistre sous le nom saisi', async () => {
    const { onSave, user } = setup()
    const name = screen.getByRole('textbox', { name: 'Nom' })
    await user.clear(name)
    await user.type(name, 'Montage tubulaire')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onSave).toHaveBeenCalledWith('Montage tubulaire')
  })

  it('enregistre aussi avec Entrée', async () => {
    const { onSave, user } = setup()
    await user.type(screen.getByRole('textbox', { name: 'Nom' }), '{Enter}')
    expect(onSave).toHaveBeenCalledWith('Note 1')
  })

  it('annule sans rien enregistrer', async () => {
    const { onSave, onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onClose).toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
  })
})

describe('<ClipSheet /> — modifier une capture', () => {
  it('montre le nom actuel', () => {
    setup({ clip })
    expect(screen.getByRole('dialog', { name: 'Modifier la note' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Torsades')
    expect(screen.getByText('Renommer ou supprimer cette note.')).toBeInTheDocument()
  })

  it('renomme', async () => {
    const { onSave, user } = setup({ clip })
    const name = screen.getByRole('textbox', { name: 'Nom' })
    await user.clear(name)
    await user.type(name, 'Grosses torsades')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onSave).toHaveBeenCalledWith('Grosses torsades')
  })

  it('supprime en deux taps, jamais par accident', async () => {
    const { onRemove, user } = setup({ clip })
    await user.click(screen.getByRole('button', { name: '🗑 Supprimer' }))
    expect(onRemove).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })
})
