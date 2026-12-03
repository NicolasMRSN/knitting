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
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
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

  describe('marqueurs magiques', () => {
    it('ouvre le panneau à la place des compteurs et le referme', async () => {
      const { user } = await setup()
      const wand = screen.getByRole('button', { name: 'Marqueurs magiques' })
      expect(wand).toHaveAttribute('aria-pressed', 'false')
      await user.click(wand)
      expect(screen.getByRole('region', { name: 'Marqueurs magiques' })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Compteurs' })).not.toBeInTheDocument()
      expect(wand).toHaveAttribute('aria-pressed', 'true')
      await user.click(screen.getByRole('button', { name: 'Fermer les marqueurs magiques' }))
      expect(screen.queryByRole('region', { name: 'Marqueurs magiques' })).not.toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Compteurs' })).toBeInTheDocument()
    })

    it('liste les marqueurs du projet et enregistre un changement de couleur et de nombres', async () => {
      const { user, repository } = await setup()
      await user.click(screen.getByRole('button', { name: 'Marqueurs magiques' }))
      await user.click(screen.getByRole('button', { name: 'Endroit' }))
      await user.click(screen.getByRole('button', { name: 'Couleur Vert' }))
      await user.click(screen.getByRole('checkbox', { name: 'Nombres' }))
      await waitFor(async () => {
        const saved = (await repository.list())[0]
        expect(saved?.markers.find((marker) => marker.name === 'Endroit')?.color).toBe('#bdeeb0')
        expect(saved?.showRunCounts).toBe(false)
      })
    })
  })

  describe('compteurs', () => {
    it('crée un compteur manuel, le fait monter et enregistre sa valeur', async () => {
      const { user, repository } = await setup()
      expect(screen.getByText(/Aucun compteur/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: '＋ Compteur' }))
      await user.type(screen.getByRole('textbox', { name: 'Nom' }), 'Torsades')
      await user.click(screen.getByRole('button', { name: 'Ajouter' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Ajouter 1 à Torsades' }))
      await user.click(screen.getByRole('button', { name: 'Ajouter 1 à Torsades' }))
      expect(screen.getByRole('button', { name: /^Torsades : 2\./ })).toBeInTheDocument()
      await waitFor(async () => expect((await repository.list())[0]?.tracker.counters[0]).toMatchObject({ name: 'Torsades', value: 2 }))
    })

    it('rappelle une règle sur le bon rang et se tait une fois acquittée', async () => {
      const { user } = await setup()
      await user.click(screen.getByRole('button', { name: '＋ Compteur' }))
      await user.type(screen.getByRole('textbox', { name: 'Nom' }), 'Diminuer')
      await user.click(screen.getByRole('radio', { name: /Tous les N rangs/ }))
      const every = screen.getByRole('spinbutton', { name: /Tous les \(rangs\)/ })
      await user.clear(every)
      await user.type(every, '2')
      await user.click(screen.getByRole('button', { name: 'Ajouter' }))

      await user.click(screen.getByRole('button', { name: /Rang suivant/ })) // rang 2 : 1 rang écoulé
      expect(screen.queryByText(/1 sur 10/)).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /Rang suivant/ })) // rang 3 : 2 rangs écoulés
      expect(screen.getByText('1 sur 10 — rang 3')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: "C'est fait" }))
      expect(screen.queryByText('1 sur 10 — rang 3')).not.toBeInTheDocument()
    })

    it('renomme et supprime un compteur depuis sa fiche', async () => {
      const { user, repository } = await setup()
      await user.click(screen.getByRole('button', { name: '＋ Compteur' }))
      await user.click(screen.getByRole('button', { name: 'Ajouter' }))
      await user.click(screen.getByRole('button', { name: /^Compteur : 0\./ }))
      const name = screen.getByRole('textbox', { name: 'Nom' })
      await user.clear(name)
      await user.type(name, 'Côtes')
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
      expect(screen.getByRole('button', { name: /^Côtes : 0\./ })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /^Côtes : 0\./ }))
      await user.click(screen.getByRole('button', { name: /Supprimer/ }))
      await user.click(screen.getByRole('button', { name: /Confirmer la suppression/ }))
      expect(screen.getByText(/Aucun compteur/)).toBeInTheDocument()
      await waitFor(async () => expect((await repository.list())[0]?.tracker.counters).toEqual([]))
    })
  })
})
