import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MemoryProjectRepository } from '../../data/memoryProjectRepository'
import type { ProjectRepository } from '../../domain/projects'
import { Tracker } from './Tracker'

async function setup(repository: ProjectRepository = new MemoryProjectRepository()) {
  const user = userEvent.setup()
  render(<Tracker repository={repository} />)
  await screen.findByRole('heading', { name: /Rang/ })
  return { user, repository }
}

describe('<Tracker />', () => {
  it('affiche un chargement puis démarre au rang 1 sans pouvoir reculer', async () => {
    render(<Tracker repository={new MemoryProjectRepository()} />)
    expect(screen.getByRole('status')).toHaveTextContent(/Chargement/)
    expect(await screen.findByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rang précédent' })).toBeDisabled()
  })

  it('montre la grille avec la colonne en cours et laisse le clavier la déplacer', async () => {
    const { user } = await setup()
    const slider = screen.getByRole('slider', { name: 'Colonne en cours' })
    expect(slider).toHaveAttribute('aria-valuenow', '1')
    slider.focus()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(slider).toHaveAttribute('aria-valuenow', '3')
  })

  it('fait tourner le mode du marqueur de rang : bande, inversé, aucun', async () => {
    const { user } = await setup()
    await user.click(screen.getByRole('button', { name: /Marqueur de rang : bande/ }))
    await user.click(screen.getByRole('button', { name: /Marqueur de rang : inversé/ }))
    await user.click(screen.getByRole('button', { name: /Marqueur de rang : aucun/ }))
    expect(screen.getByRole('button', { name: /Marqueur de rang : bande/ })).toBeInTheDocument()
  })

  it('avance au rang suivant et revient', async () => {
    const { user } = await setup()
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    expect(screen.getByRole('heading', { name: /Rang 2/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Rang précédent' }))
    expect(screen.getByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
  })

  it('enregistre le rang à chaque tap et le retrouve à la réouverture', async () => {
    const { user, repository } = await setup()
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    await waitFor(async () => expect((await repository.list())[0]?.tracker.row).toBe(3))

    document.body.innerHTML = ''
    render(<Tracker repository={repository} />)
    expect(await screen.findByRole('heading', { name: /Rang 3/ })).toBeInTheDocument()
  })

  it('enregistre aussi le mode du marqueur de rang', async () => {
    const { user, repository } = await setup()
    await user.click(screen.getByRole('button', { name: /Marqueur de rang : bande/ }))
    await waitFor(async () => expect((await repository.list())[0]?.rowMode).toBe('inverted'))
  })

  it("prévient quand le dernier changement n'a pas pu être enregistré", async () => {
    const { user, repository } = await setup()
    vi.spyOn(repository, 'save').mockRejectedValue(new Error('quota'))
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/pas enregistré/)
    expect(screen.getByRole('heading', { name: /Rang 2/ })).toBeInTheDocument()
  })

  it('propose la sauvegarde JSON', async () => {
    await setup()
    expect(screen.getByRole('button', { name: 'Exporter une sauvegarde' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Importer une sauvegarde' })).toBeInTheDocument()
  })
})
