import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Sheet } from './Sheet'

function Harness({ onClose = vi.fn() }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Ouvrir</button>
      {open && (
        <Sheet
          title="Nouveau compteur"
          onClose={() => {
            onClose()
            setOpen(false)
          }}
        >
          <label>
            Nom
            <input />
          </label>
          <button>Ajouter</button>
        </Sheet>
      )}
    </>
  )
}

describe('<Sheet />', () => {
  it('est une boîte de dialogue modale nommée par son titre', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    const dialog = screen.getByRole('dialog', { name: 'Nouveau compteur' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
  })

  it("met le focus sur le premier champ à l'ouverture et le rend à la fermeture", async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const opener = screen.getByRole('button', { name: 'Ouvrir' })
    await user.click(opener)
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('se ferme avec Échap et avec le bouton Fermer', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<Harness onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('garde le focus quand l’élément qui l’avait disparaît : Échap ferme toujours', async () => {
    const onClose = vi.fn()
    function Vanishing() {
      const [gone, setGone] = useState(false)
      return (
        <Sheet title="Documents" onClose={onClose}>
          {!gone && <button onClick={() => setGone(true)}>Retirer</button>}
          <button disabled={gone}>Autre</button>
        </Sheet>
      )
    }
    const user = userEvent.setup()
    render(<Vanishing />)
    await user.click(screen.getByRole('button', { name: 'Retirer' }))
    expect(screen.getByRole('dialog')).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Autre' })).not.toHaveFocus()
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('se ferme en touchant le fond, pas le contenu', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<Harness onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await user.click(screen.getByRole('textbox', { name: 'Nom' }))
    expect(onClose).not.toHaveBeenCalled()
    await user.click(screen.getByTestId('sheet-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('garde le focus dans la feuille avec Tab et Maj+Tab', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    const close = screen.getByRole('button', { name: 'Fermer' })
    const add = screen.getByRole('button', { name: 'Ajouter' })
    add.focus()
    await user.tab()
    expect(close).toHaveFocus() // reboucle sur le premier élément
    await user.tab({ shift: true })
    expect(add).toHaveFocus() // et dans l'autre sens
  })
})
