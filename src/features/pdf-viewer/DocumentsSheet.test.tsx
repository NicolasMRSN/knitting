import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../domain/documents'
import { createPageGrid } from '../../domain/pagegrid'
import { DocumentsSheet } from './DocumentsSheet'

const documents = [
  createDocument({ id: 'a', projectId: 'p1', fileName: 'pull.pdf', pageCount: 3, now: 1 }),
  createDocument({ id: 'b', projectId: 'p1', fileName: 'semaine2.pdf', pageCount: 2, now: 2 }),
]
const grid = createPageGrid({ id: 'g1', name: 'Talon', documentId: 'a', page: 1, box: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9 }, columns: 10, rows: 8 })

function setup(error: string | null = null) {
  const callbacks = { onShow: vi.fn(), onAdd: vi.fn(), onRemoveDocument: vi.fn(), onRemoveGrid: vi.fn(), onClose: vi.fn() }
  const user = userEvent.setup()
  render(<DocumentsSheet documents={documents} selectedId="b" grids={[grid]} error={error} {...callbacks} />)
  return { user, ...callbacks }
}

describe('<DocumentsSheet />', () => {
  it('liste les PDF du patron et affiche celui qu’on choisit', async () => {
    const { user, onShow } = setup()
    expect(screen.getByRole('dialog', { name: '📘 Documents et grilles' })).toBeInTheDocument()
    expect(screen.getByText('pull · 3 p.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Affiché : semaine2' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Afficher pull' }))
    expect(onShow).toHaveBeenCalledWith('a')
  })

  it('retire un PDF en deux appuis, après avoir dit ce qui part avec', async () => {
    const { user, onRemoveDocument } = setup()
    expect(screen.getByText(/retire aussi ses grilles, ses notes et ses gribouillis/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retirer pull' }))
    expect(onRemoveDocument).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer pull' }))
    expect(onRemoveDocument).toHaveBeenCalledExactlyOnceWith('a')
  })

  it('retire une grille en deux appuis, sans toucher aux PDF', async () => {
    const { user, onRemoveGrid, onRemoveDocument } = setup()
    expect(screen.getByText('Talon · 8 rangs')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retirer Talon' }))
    await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer Talon' }))
    expect(onRemoveGrid).toHaveBeenCalledExactlyOnceWith('g1')
    expect(onRemoveDocument).not.toHaveBeenCalled()
  })

  it('ajoute un PDF depuis le téléphone', async () => {
    const { user, onAdd } = setup()
    const file = new File(['%PDF'], 'suite.pdf', { type: 'application/pdf' })
    await user.upload(screen.getByLabelText('Fichier PDF à ajouter'), file)
    expect(onAdd).toHaveBeenCalledExactlyOnceWith(file)
  })

  it('dit ce qui n’a pas marché', () => {
    setup('Impossible de retirer ce PDF.')
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de retirer ce PDF.')
  })
})
