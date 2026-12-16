import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderPageImage } from '../pdf-viewer/pageImage'
import { MemoryDocumentRepository } from '../../data/memoryDocumentRepository'
import { MemoryProjectRepository } from '../../data/memoryProjectRepository'
import { createProject, createSection, createWrittenProject, type Project, type ProjectRepository } from '../../domain/projects'
import { fakePdfBytes, fakePdfEngine } from '../pdf-viewer/fakePdfEngine'
import { Tracker } from './Tracker'

function renderTracker(repository: ProjectRepository, documents = new MemoryDocumentRepository()) {
  return render(<Tracker repository={repository} documentRepository={documents} pdfEngine={fakePdfEngine()} />)
}

async function setup(repository: ProjectRepository = new MemoryProjectRepository()) {
  const user = userEvent.setup()
  renderTracker(repository)
  await screen.findByRole('heading', { name: /Rang/ })
  return { user, repository }
}

// Le faux moteur ne dessine rien : sans image de page, la détection ne trouve rien (comme avant) et la comparaison des cases échoue.
vi.mock('../pdf-viewer/pageImage', () => ({ renderPageImage: vi.fn(async () => null) }))

const SLOW_RENDER = 4000

describe('<Tracker />', () => {
  it('affiche un chargement puis démarre au rang 1 sans pouvoir reculer', async () => {
    renderTracker(new MemoryProjectRepository())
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

  it('règle les marqueurs depuis « Marqueurs » : mode du rang et couleurs, enregistrés aussitôt', async () => {
    const { user, repository } = await setup()
    await user.click(screen.getByRole('button', { name: 'Marqueurs' }))
    const colors = screen.getByRole('group', { name: 'Couleur de la colonne' })
    await user.click(within(colors).getByRole('button', { name: 'bleu' }))
    await user.click(screen.getByRole('button', { name: 'Inversé' }))
    await user.click(screen.getByRole('checkbox', { name: /pair \/ impair/ }))
    await waitFor(async () =>
      expect((await repository.list())[0]).toMatchObject({ rowMode: 'inverted', markerStyle: { columnColor: '#3a78c2', parity: true } }),
    )
    expect(screen.getByRole('group', { name: 'Voile des rangs impairs (en ce moment)' })).toBeInTheDocument()
  })

  it('avance au rang suivant et revient', async () => {
    const { user } = await setup()
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    expect(screen.getByRole('heading', { name: /Rang 2/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Rang précédent' }))
    expect(screen.getByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
  })

  // Les mains occupées, on tape sans regarder : le lecteur d'écran doit annoncer le rang (WCAG 4.1.3).
  it('annonce le rang courant aux lecteurs d’écran à chaque changement', async () => {
    const { user } = await setup()
    const announcement = screen.getByRole('status', { name: 'Position dans le patron' })
    expect(announcement).toHaveTextContent(/^Rang 1 sur \d+/)
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    expect(announcement).toHaveTextContent(/^Rang 2 sur \d+/)
  })

  it('enregistre le rang à chaque tap et le retrouve à la réouverture', async () => {
    const { user, repository } = await setup()
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    await waitFor(async () => expect((await repository.list())[0]?.tracker.row).toBe(3))

    document.body.innerHTML = ''
    renderTracker(repository)
    expect(await screen.findByRole('heading', { name: /Rang 3/ })).toBeInTheDocument()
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
    expect(screen.getByRole('button', { name: 'Importer un PDF ou une sauvegarde' })).toBeInTheDocument()
  })

  describe('PDF du patron', () => {
    const pdf = (name: string, pageCount: number) => new File([fakePdfBytes(pageCount)], name, { type: 'application/pdf' })

    it('invite à ajouter un PDF, puis montre le bandeau des pages et la page dans les notes', async () => {
      const { user } = await setup()
      expect(screen.getByText(/Ajoutez le PDF de votre patron/)).toBeInTheDocument()
      expect(screen.queryByRole('group', { name: 'Pages du PDF' })).not.toBeInTheDocument()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('chale.pdf', 3))
      expect(await screen.findByRole('group', { name: 'Pages du PDF' })).toBeInTheDocument()
      expect(await screen.findByRole('img', { name: 'Page 1 sur 3 de chale' })).toBeInTheDocument()
      expect(screen.queryByRole('tablist', { name: 'PDF du patron' })).not.toBeInTheDocument()
    })

    it('change de page au bandeau et garde la page de chaque PDF', async () => {
      const { user } = await setup()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('semaine1.pdf', 4))
      await user.click(await screen.findByRole('button', { name: 'Page 3' }))
      expect(await screen.findByRole('img', { name: 'Page 3 sur 4 de semaine1' })).toBeInTheDocument()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('semaine2.pdf', 2))
      expect(await screen.findByRole('img', { name: 'Page 1 sur 2 de semaine2' })).toBeInTheDocument()
      await user.click(screen.getByRole('tab', { name: 'semaine1' }))
      expect(await screen.findByRole('img', { name: 'Page 3 sur 4 de semaine1' })).toBeInTheDocument()
    })

    it('retrouve le PDF à la réouverture', async () => {
      const repository = new MemoryProjectRepository()
      const documents = new MemoryDocumentRepository()
      const first = renderTracker(repository, documents)
      await screen.findByRole('heading', { name: /Rang/ })
      await userEvent.setup().upload(screen.getByLabelText('Ajouter un PDF'), pdf('chale.pdf', 2))
      // pdf.js factice + jsdom : sous la charge de la couverture, 1 s (défaut) est parfois trop juste.
      await screen.findByRole('img', { name: /de chale/ }, { timeout: SLOW_RENDER })
      first.unmount()
      renderTracker(repository, documents)
      expect(await screen.findByRole('img', { name: 'Page 1 sur 2 de chale' }, { timeout: SLOW_RENDER })).toBeInTheDocument()
    })

    it('se range pendant l’édition des marqueurs magiques, et revient ensuite', async () => {
      const { user } = await setup()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('chale.pdf', 2))
      await screen.findByRole('group', { name: 'Pages du PDF' })
      await user.click(screen.getByRole('button', { name: 'Marqueurs magiques' }))
      expect(screen.queryByRole('group', { name: 'Pages du PDF' })).not.toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Notes et page du PDF' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Fermer les marqueurs magiques' }))
      expect(await screen.findByRole('group', { name: 'Pages du PDF' })).toBeInTheDocument()
    })

    it('retirer un autre PDF laisse la capture regardée à l’écran', async () => {
      renderTracker(new MemoryProjectRepository(), new MemoryDocumentRepository())
      await screen.findByRole('heading', { name: /Rang/ })
      const user = userEvent.setup()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('ancien.pdf', 1))
      await screen.findByRole('img', { name: 'Page 1 sur 1 de ancien' })
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('chale.pdf', 3))
      await screen.findByRole('img', { name: 'Page 1 sur 3 de chale' })
      await user.click(screen.getByRole('button', { name: 'Options des notes' }))
      await user.click(screen.getByRole('menuitem', { name: /Nouvelle note/ }))
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
      const note = await screen.findByRole('img', { name: /^Note :/ })
      await user.click(screen.getByRole('button', { name: 'chale : documents et grilles' }))
      await user.click(screen.getByRole('button', { name: 'Retirer ancien' }))
      await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer ancien' }))
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Retirer ancien' })).not.toBeInTheDocument())
      expect(note).toBeInTheDocument()
    })

    it('capture la zone affichée, la montre à la place de la page et la retrouve à la réouverture', async () => {
      const repository = new MemoryProjectRepository()
      const documents = new MemoryDocumentRepository()
      const first = renderTracker(repository, documents)
      await screen.findByRole('heading', { name: /Rang/ })
      const user = userEvent.setup()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('chale.pdf', 3))
      await screen.findByRole('img', { name: 'Page 1 sur 3 de chale' })
      await user.click(screen.getByRole('button', { name: 'Options des notes' }))
      await user.click(screen.getByRole('menuitem', { name: /Nouvelle note/ }))
      const name = screen.getByRole('textbox', { name: 'Nom' })
      await user.clear(name)
      await user.type(name, 'Torsades')
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
      expect(await screen.findByRole('img', { name: 'Note : Torsades' })).toBeInTheDocument()
      const notes = screen.getByRole('tablist', { name: 'Notes' })
      expect(within(notes).getByRole('tab', { name: 'Torsades' })).toHaveAttribute('aria-selected', 'true')
      await waitFor(async () => expect((await repository.list())[0]?.reading?.clipId).toBeDefined())
      first.unmount()

      // La capture regardée est retrouvée telle quelle : on reprend où l'on en était.
      renderTracker(repository, documents)
      expect(await screen.findByRole('img', { name: 'Note : Torsades' }, { timeout: SLOW_RENDER })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: 'Torsades' })).toHaveAttribute('aria-selected', 'true')
    })

    it('retrouve la page regardée à la réouverture', async () => {
      const repository = new MemoryProjectRepository()
      const documents = new MemoryDocumentRepository()
      const first = renderTracker(repository, documents)
      await screen.findByRole('heading', { name: /Rang/ })
      const user = userEvent.setup()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('chale.pdf', 4))
      await user.click(await screen.findByRole('button', { name: 'Page 3' }))
      await screen.findByRole('img', { name: 'Page 3 sur 4 de chale' })
      await waitFor(async () => expect((await repository.list())[0]?.reading).toMatchObject({ page: 3 }))
      first.unmount()

      renderTracker(repository, documents)
      expect(await screen.findByRole('img', { name: 'Page 3 sur 4 de chale' }, { timeout: SLOW_RENDER })).toBeInTheDocument()
    })

    it('retrouve le PDF regardé plutôt que le dernier ajouté (tricot mystère)', async () => {
      const repository = new MemoryProjectRepository()
      const documents = new MemoryDocumentRepository()
      const first = renderTracker(repository, documents)
      await screen.findByRole('heading', { name: /Rang/ })
      const user = userEvent.setup()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('semaine1.pdf', 3))
      await screen.findByRole('img', { name: /de semaine1/ })
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('semaine2.pdf', 2))
      await screen.findByRole('img', { name: /de semaine2/ })
      await user.click(screen.getByRole('tab', { name: 'semaine1' }))
      await screen.findByRole('img', { name: /de semaine1/ })
      await waitFor(async () => expect((await repository.list())[0]?.reading).toMatchObject({ page: 1 }))
      first.unmount()

      renderTracker(repository, documents)
      expect(await screen.findByRole('img', { name: 'Page 1 sur 3 de semaine1' }, { timeout: SLOW_RENDER })).toBeInTheDocument()
    })

    it('ignore une lecture dont le PDF a disparu, sans la réécrire', async () => {
      const repository = new MemoryProjectRepository()
      const documents = new MemoryDocumentRepository()
      const other = { ...createProject({ id: 'autre', name: 'Autre', totalRows: 10, totalStitches: 10, now: 1 }), reading: { documentId: 'absent', page: 9 } }
      await repository.save(other)
      renderTracker(repository, documents)
      await screen.findByRole('heading', { name: /Rang/ })
      // Un PDF disparu : la lecture est ignorée, le suivi ne plante pas et n'invente rien.
      expect(screen.getByText(/Ajoutez le PDF de votre patron/)).toBeInTheDocument()
      expect((await repository.list())[0]?.reading).toEqual({ documentId: 'absent', page: 9 })
    })

    it('revient à la page en touchant le bandeau des pages', async () => {
      const { user } = await setup()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('chale.pdf', 3))
      await screen.findByRole('img', { name: 'Page 1 sur 3 de chale' })
      await user.click(screen.getByRole('button', { name: 'Options des notes' }))
      await user.click(screen.getByRole('menuitem', { name: /Nouvelle note/ }))
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
      await screen.findByRole('img', { name: 'Note : Note 1' })
      await user.click(screen.getByRole('button', { name: 'Page 2' }))
      expect(await screen.findByRole('img', { name: 'Page 2 sur 3 de chale' })).toBeInTheDocument()
    })

    it('garde les captures de chaque PDF à part (tricot mystère)', async () => {
      const { user } = await setup()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('semaine1.pdf', 2))
      await screen.findByRole('img', { name: /de semaine1/ })
      await user.click(screen.getByRole('button', { name: 'Options des notes' }))
      await user.click(screen.getByRole('menuitem', { name: /Nouvelle note/ }))
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
      await screen.findByRole('img', { name: 'Note : Note 1' })
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('semaine2.pdf', 2))
      await screen.findByRole('img', { name: /de semaine2/ })
      expect(screen.queryByRole('tab', { name: 'Note 1' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('tab', { name: 'semaine1' }))
      expect(await screen.findByRole('tab', { name: 'Note 1' })).toBeInTheDocument()
    })

    it('réduit les notes pour laisser la place à la grille', async () => {
      const { user } = await setup()
      await user.upload(screen.getByLabelText('Ajouter un PDF'), pdf('chale.pdf', 2))
      await screen.findByRole('img', { name: /de chale/ })
      await user.click(screen.getByRole('button', { name: 'Options des notes' }))
      await user.click(screen.getByRole('menuitem', { name: /Taille de l’aperçu/ })) // grand
      await user.click(screen.getByRole('button', { name: 'Options des notes' }))
      await user.click(screen.getByRole('menuitem', { name: /Taille de l’aperçu/ })) // réduit
      expect(screen.queryByRole('img', { name: /de chale/ })).not.toBeInTheDocument()
    })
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

    it('lie deux compteurs : quand l’un monte, l’autre aussi, et un rang ne compte qu’une fois', async () => {
      const { user, repository } = await setup()
      await user.click(screen.getByRole('button', { name: '＋ Compteur' }))
      await user.type(screen.getByRole('textbox', { name: 'Nom' }), 'Droite')
      await user.click(screen.getByRole('button', { name: 'Ajouter' }))
      await user.click(screen.getByRole('button', { name: '＋ Compteur' }))
      await user.type(screen.getByRole('textbox', { name: 'Nom' }), 'Gauche')
      await user.click(screen.getByRole('checkbox', { name: 'Droite' }))
      await user.click(screen.getByRole('button', { name: 'Ajouter' }))
      await user.click(screen.getByRole('button', { name: 'Ajouter 1 à Droite' }))
      await waitFor(async () => expect((await repository.list())[0]?.tracker.counters).toMatchObject([{ value: 1 }, { value: 1 }]))
      expect(screen.getByRole('button', { name: /^Gauche, lié : 1\./ })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /^Gauche, lié/ }))
      await user.click(screen.getByRole('checkbox', { name: 'Droite' }))
      await user.click(screen.getByRole('button', { name: 'Fermer' }))
      expect(screen.getByRole('button', { name: /^Gauche : 1\./ })).toBeInTheDocument()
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

const writtenProject = (row = 1): Project => {
  const base = createWrittenProject({
    id: 'ecrit',
    name: 'Pull Skratstillet',
    sections: [createSection({ id: 's1', name: 'Bas devant', rows: 20 }), createSection({ id: 's2', name: 'Corps', rows: 100 })],
    now: 5000,
  })
  return { ...base, tracker: { ...base.tracker, row } }
}

describe('<Tracker /> — patron écrit (sans grille)', () => {
  async function openWritten(row = 1, documents = new MemoryDocumentRepository()) {
    const repository = new MemoryProjectRepository()
    await repository.save(writtenProject(row))
    const user = userEvent.setup()
    renderTracker(repository, documents)
    await screen.findByRole('heading', { name: /Rang/ })
    return { user, repository }
  }

  it('ne montre ni grille, ni colonne, ni marqueurs magiques', async () => {
    await openWritten()
    expect(screen.queryByRole('slider', { name: 'Colonne en cours' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marqueurs magiques' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marqueurs' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Rang 1/ })).toHaveTextContent('/ 120')
  })

  it('dit dans quelle section on est, et passe à la suivante sans remettre le rang à zéro', async () => {
    const { user } = await openWritten(20)
    expect(screen.getByText('Bas devant')).toBeInTheDocument()
    expect(screen.getByText('rang 20 sur 20')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    expect(screen.getByRole('heading', { name: /Rang 21/ })).toBeInTheDocument()
    expect(screen.getByText('Corps')).toBeInTheDocument()
    expect(screen.getByText('rang 1 sur 100')).toBeInTheDocument()
  })

  it('annonce la section avec le rang aux lecteurs d’écran', async () => {
    const { user } = await openWritten(20)
    const announcement = screen.getByRole('status', { name: 'Position dans le patron' })
    expect(announcement).toHaveTextContent('Rang 20 sur 120, Bas devant, rang 20 sur 20')
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    expect(announcement).toHaveTextContent('Rang 21 sur 120, Corps, rang 1 sur 100')
  })

  it('enregistre le rang comme pour un projet à grille', async () => {
    const { user, repository } = await openWritten()
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    await waitFor(async () => expect((await repository.get('ecrit'))?.tracker.row).toBe(2))
  })

  it('modifie le nom et les sections : le total, la section affichée et le stockage suivent', async () => {
    const { user, repository } = await openWritten(25)
    await user.click(screen.getByRole('button', { name: 'Modifier le projet' }))
    await user.clear(screen.getByLabelText('Nom du projet'))
    await user.type(screen.getByLabelText('Nom du projet'), 'Skratstillet')
    await user.clear(screen.getByLabelText('Nom de la section 2'))
    await user.type(screen.getByLabelText('Nom de la section 2'), 'Tronc')
    await user.clear(screen.getByLabelText('Rangs de la section 2'))
    await user.type(screen.getByLabelText('Rangs de la section 2'), '80')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Rang 25/ })).toHaveTextContent('/ 100')
    expect(screen.getByText('Tronc')).toBeInTheDocument()
    expect(screen.getByText('rang 5 sur 80')).toBeInTheDocument()
    await waitFor(async () => {
      const saved = await repository.get('ecrit')
      expect(saved?.name).toBe('Skratstillet')
      expect(saved?.tracker.totalRows).toBe(100)
    })
  })

  it('rend le focus au bouton « Modifier le projet » après l’enregistrement', async () => {
    const { user } = await openWritten()
    await user.click(screen.getByRole('button', { name: 'Modifier le projet' }))
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.getByRole('button', { name: 'Modifier le projet' })).toHaveFocus()
  })

  describe('grilles repérées sur le PDF', () => {
    const pdf = new File([fakePdfBytes(3)], 'pull.pdf', { type: 'application/pdf' })

    async function openWithPdf(row = 1, documents = new MemoryDocumentRepository()) {
      const opened = await openWritten(row, documents)
      await opened.user.upload(screen.getByLabelText('Ajouter un PDF'), pdf)
      await screen.findByRole('img', { name: /de pull/ }, { timeout: SLOW_RENDER })
      return opened
    }

    // « ＋ Grille » (rangée du haut) lance la recherche ; le jeu de test ne trouve rien : cadre au milieu de la page, 10 colonnes × 8 rangs, enregistré tel quel.
    async function addGrid(user: ReturnType<typeof userEvent.setup>, trigger: RegExp | string = 'Ajouter une grille') {
      await user.click(screen.getByRole('button', { name: trigger }))
      await user.click(await screen.findByRole('button', { name: 'Utiliser cette grille' }))
    }

    const tapCenterOf = (zone: HTMLElement) => {
      const surface = within(zone).getByTestId('notes-surface')
      fireEvent.pointerDown(surface, { pointerId: 1, clientX: 180, clientY: 260, button: 0 })
      fireEvent.pointerUp(surface, { pointerId: 1, clientX: 180, clientY: 260 })
    }

    it('ajoute la première grille : elle est suivie, le suivi prend ses colonnes, tout est enregistré', async () => {
      const { user, repository } = await openWithPdf()
      await addGrid(user)
      expect(await screen.findByRole('status', { name: 'Colonne en cours' })).toHaveTextContent('Colonne 1 / 10')
      await waitFor(async () => {
        const saved = await repository.get('ecrit')
        expect(saved?.pageGrids).toMatchObject([{ name: 'Grille 1', page: 1, columns: 10, rows: 8, done: 0 }])
        expect(saved?.activeGridId).toBe(saved?.pageGrids?.[0]?.id)
        expect(saved?.tracker.totalStitches).toBe(10)
      })
    })

    it('met la grille suivie dans son conteneur, et les notes dessous : elles ne disparaissent plus', async () => {
      const { user } = await openWithPdf()
      expect(screen.getByRole('region', { name: 'Notes et page du PDF' })).toHaveAttribute('data-fill', 'true')
      await addGrid(user)
      expect(await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })).toBeInTheDocument()
      const notes = screen.getByRole('region', { name: 'Notes et page du PDF' })
      expect(notes).toHaveAttribute('data-fill', 'false')
      expect(screen.getByRole('group', { name: 'Grilles du patron' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Grille 1 · suivie' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('met « Rang suivant » sous la grille, encadré des flèches de colonne, avant les notes (retour QA)', async () => {
      const { user } = await openWithPdf()
      await addGrid(user)
      const zone = await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      const next = screen.getByRole('button', { name: /Rang suivant/ })
      const notes = screen.getByRole('region', { name: 'Notes et page du PDF' })
      expect(zone.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(next.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Colonne suivante (vers la gauche)' }).parentElement).toBe(next.parentElement)
      expect(screen.getAllByRole('button', { name: /Rang suivant/ })).toHaveLength(1)
    })

    it('masque le marqueur de colonne depuis « Marqueurs » : plus de trait ni de flèches, et le choix est retenu', async () => {
      const { user, repository } = await openWithPdf()
      await addGrid(user)
      await screen.findByRole('button', { name: 'Colonne suivante (vers la gauche)' })
      await user.click(screen.getByRole('button', { name: 'Marqueurs' }))
      await user.click(within(screen.getByRole('group', { name: 'Marqueur de colonne' })).getByRole('button', { name: 'Masqué' }))
      await user.click(screen.getByRole('button', { name: 'Fermer' }))
      expect(screen.queryByRole('button', { name: 'Colonne suivante (vers la gauche)' })).not.toBeInTheDocument()
      expect(screen.queryByRole('slider', { name: 'Marqueur de colonne' })).not.toBeInTheDocument()
      await waitFor(async () => expect((await repository.get('ecrit'))?.columnHidden).toBe(true))
    })

    it('avance la colonne avec les boutons, et la retient', async () => {
      const { user, repository } = await openWithPdf()
      await addGrid(user)
      await user.click(await screen.findByRole('button', { name: 'Colonne suivante (vers la gauche)' }))
      await user.click(screen.getByRole('button', { name: 'Colonne suivante (vers la gauche)' }))
      expect(screen.getByRole('status', { name: 'Colonne en cours' })).toHaveTextContent('Colonne 3 / 10')
      await waitFor(async () => expect((await repository.get('ecrit'))?.tracker.stitch).toBe(3))
    })

    it('ajoute une deuxième grille sans quitter la première, puis saute à la deuxième d’un seul toucher', async () => {
      const { user, repository } = await openWithPdf(7)
      await addGrid(user)
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await addGrid(user, 'Ajouter une grille')
      await user.click(await screen.findByRole('button', { name: 'Grille 2' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await screen.findByRole('region', { name: 'Grille suivie : Grille 2' })
      await waitFor(async () => {
        const saved = await repository.get('ecrit')
        expect(saved?.pageGrids).toHaveLength(2)
        expect(saved?.pageGrids?.map((grid) => grid.name)).toEqual(['Grille 1', 'Grille 2'])
        expect(saved?.activeGridId).toBe(saved?.pageGrids?.[1]?.id)
        // Chaque grille garde sa propre place : la nouvelle commence à son rang 1, quel que soit le rang du projet.
        expect(saved?.pageGrids?.[1]?.done).toBe(0)
      })
    })

    it('change de grille sans toucher à la place de chacune, et « Rang suivant » n’avance que la grille suivie', async () => {
      const { user, repository } = await openWithPdf(7)
      await addGrid(user)
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await addGrid(user, 'Ajouter une grille')
      await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
      await user.click(screen.getByRole('button', { name: 'Grille 2' }))
      await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
      await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
      await user.click(screen.getByRole('button', { name: 'Grille 1' }))
      await waitFor(async () => {
        const saved = await repository.get('ecrit')
        expect(saved?.pageGrids?.map((grid) => grid.done)).toEqual([1, 2])
        expect(saved?.tracker.row).toBe(10)
      })
    })

    it('dit sur « Rang suivant » où l’on en est dans la grille suivie', async () => {
      const { user } = await openWithPdf(7)
      expect(screen.getByRole('button', { name: /Rang suivant/ })).not.toHaveTextContent('tricoté')
      await addGrid(user)
      const next = screen.getByRole('button', { name: /Rang suivant/ })
      await waitFor(() => expect(next).toHaveTextContent('Grille 1 : rang 1 / 8 · 0 tricoté'))
      await user.click(next)
      await user.click(next)
      expect(next).toHaveTextContent('Grille 1 : rang 3 / 8 · 2 tricotés')
    })

    it('lie deux grilles depuis la fiche : un seul appui les avance, et ne compte qu’un rang', async () => {
      const { user, repository } = await openWithPdf(7)
      await addGrid(user)
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await addGrid(user, 'Ajouter une grille')
      await user.click(screen.getByRole('button', { name: /^Grille 1/ }))
      await user.click(screen.getByRole('checkbox', { name: 'Grille 2' }))
      await user.click(screen.getByRole('button', { name: 'Rang de la grille : plus' }))
      await user.click(screen.getByRole('button', { name: 'Fermer' }))
      await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
      await waitFor(async () => {
        const saved = await repository.get('ecrit')
        expect(saved?.pageGrids?.map((grid) => grid.done)).toEqual([2, 1])
        expect(saved?.tracker.row).toBe(8)
      })
    })

    it('un compteur attaché à une grille ne bouge pas quand on tricote sur une autre', async () => {
      const { user } = await openWithPdf(7)
      await addGrid(user)
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await addGrid(user, 'Ajouter une grille')
      await user.click(screen.getByRole('button', { name: '＋ Compteur' }))
      await user.type(screen.getByRole('textbox', { name: 'Nom' }), 'Motif')
      await user.click(screen.getByRole('radio', { name: /Avec chaque rang/ }))
      await user.selectOptions(screen.getByRole('combobox', { name: 'Compte les rangs de' }), 'Grille 1')
      await user.click(screen.getByRole('button', { name: 'Ajouter' }))
      await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
      expect(screen.getByRole('button', { name: /^Motif : 1, .*Grille 1/ })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Grille 2' }))
      await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
      expect(screen.getByRole('button', { name: /^Motif : 1, .*Grille 1/ })).toBeInTheDocument()
    })

    it('retire un PDF depuis le haut de l’écran, avec ses grilles', async () => {
      const documents = new MemoryDocumentRepository()
      const { user, repository } = await openWithPdf(1, documents)
      await addGrid(user)
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await user.click(screen.getByRole('button', { name: 'pull : documents et grilles' }))
      await user.click(screen.getByRole('button', { name: 'Retirer pull' }))
      await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer pull' }))
      await waitFor(async () => expect((await repository.get('ecrit'))?.pageGrids).toBeUndefined())
      expect(await documents.listByProject('ecrit')).toEqual([])
      expect(screen.queryByRole('region', { name: 'Grille suivie : Grille 1' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Fermer' }))
      expect(screen.getByRole('button', { name: '＋ PDF : documents et grilles' })).toBeInTheDocument()
    })

    it('voile le reste de la grille quand on passe le marqueur de rang en « Inversé »', async () => {
      const { user } = await openWithPdf()
      await addGrid(user)
      const zone = await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await user.click(screen.getByRole('button', { name: 'Marqueurs' }))
      await user.click(screen.getByRole('button', { name: 'Inversé' }))
      await user.click(screen.getByRole('button', { name: 'Fermer' }))
      await waitFor(() => expect(zone.querySelector('.grid-veil')).toBeInTheDocument())
      expect(zone.querySelector('.grid-band')).not.toBeInTheDocument()
    })

    it('importer un autre PDF ne retire pas la grille suivie : sa fenêtre reste, les notes montrent le nouveau PDF', async () => {
      const { user } = await openWithPdf()
      await addGrid(user)
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await user.upload(screen.getByLabelText('Ajouter un PDF'), new File([fakePdfBytes(2)], 'semaine2.pdf', { type: 'application/pdf' }))
      expect(await screen.findByRole('img', { name: /de semaine2/ }, { timeout: SLOW_RENDER })).toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Grille suivie : Grille 1' })).toBeInTheDocument()
      expect(screen.queryByText(/est dans un autre PDF/)).not.toBeInTheDocument()
    })

    it('renomme une grille depuis sa fiche', async () => {
      const { user, repository } = await openWithPdf()
      await addGrid(user)
      await user.click(await screen.findByRole('button', { name: 'Grille 1 · suivie' }))
      const name = screen.getByLabelText('Nom')
      await user.clear(name)
      await user.type(name, 'Talon')
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
      await waitFor(async () => expect((await repository.get('ecrit'))?.pageGrids?.[0]?.name).toBe('Talon'))
      expect(screen.getByRole('region', { name: 'Grille suivie : Talon' })).toBeInTheDocument()
    })

    it('changer de PDF dans l’aperçu du bas laisse la grille du haut en place, sans la recharger (retour QA)', async () => {
      const { user } = await openWithPdf()
      await addGrid(user)
      const zone = await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      const second = new File([fakePdfBytes(2)], 'suite.pdf', { type: 'application/pdf' })
      await user.upload(screen.getByLabelText('Ajouter un PDF'), second)
      await screen.findByRole('img', { name: /de suite/ }, { timeout: SLOW_RENDER })
      expect(zone).toBeInTheDocument()
      await user.click(screen.getByRole('tab', { name: /^pull/ }))
      await screen.findByRole('img', { name: /de pull/ }, { timeout: SLOW_RENDER })
      expect(zone).toBeInTheDocument()
    })

    it('réserve la place de la grille pendant que son PDF se charge : « Rang suivant » ne saute pas sous le doigt', async () => {
      let hold = false
      class SlowDocuments extends MemoryDocumentRepository {
        override data(id: string) {
          return hold ? new Promise<never>(() => {}) : super.data(id)
        }
      }
      const { user } = await openWithPdf(1, new SlowDocuments())
      await addGrid(user)
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await user.click(await screen.findByRole('button', { name: 'Grille 1 · suivie' }))
      await user.click(screen.getByRole('button', { name: 'Régler le cadre' }))
      hold = true
      await user.click(await screen.findByRole('button', { name: 'Annuler' }))
      const placeholder = screen.getByTestId('grid-zone-loading')
      const next = screen.getByRole('button', { name: /Rang suivant/ })
      expect(placeholder.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('pendant le réglage d’un cadre, les documents et grilles ne se retirent pas sous ses pieds', async () => {
      const { user } = await openWithPdf()
      await addGrid(user)
      await user.click(await screen.findByRole('button', { name: 'Grille 1 · suivie' }))
      await user.click(screen.getByRole('button', { name: 'Régler le cadre' }))
      await screen.findByRole('button', { name: 'Utiliser cette grille' })
      expect(screen.getByRole('button', { name: 'pull : documents et grilles' })).toBeDisabled()
    })

    it('règle le cadre d’une grille depuis sa fiche', async () => {
      const { user, repository } = await openWithPdf()
      await addGrid(user)
      await user.click(await screen.findByRole('button', { name: 'Grille 1 · suivie' }))
      await user.click(screen.getByRole('button', { name: 'Régler le cadre' }))
      await user.click(await screen.findByRole('button', { name: 'Moins de colonnes' }))
      await user.click(screen.getByRole('button', { name: 'Utiliser cette grille' }))
      await waitFor(async () => {
        const saved = await repository.get('ecrit')
        expect(saved?.pageGrids?.[0]).toMatchObject({ columns: 9, rows: 8 })
        expect(saved?.tracker.totalStitches).toBe(9)
      })
      expect(screen.getByRole('status', { name: 'Colonne en cours' })).toHaveTextContent('Colonne 1 / 9')
    })

    it('retire la dernière grille : le suivi n’a plus qu’une colonne, et la page reprend toute la place', async () => {
      const { user, repository } = await openWithPdf()
      await addGrid(user)
      await user.click(await screen.findByRole('button', { name: 'Grille 1 · suivie' }))
      await user.click(screen.getByRole('button', { name: 'Retirer la grille' }))
      await user.click(screen.getByRole('button', { name: 'Sûr ? Retirer la grille' }))
      await waitFor(async () => {
        const saved = await repository.get('ecrit')
        expect(saved).not.toHaveProperty('pageGrids')
        expect(saved).not.toHaveProperty('activeGridId')
        expect(saved?.tracker.totalStitches).toBe(1)
      })
      expect(screen.queryByRole('region', { name: /Grille suivie/ })).not.toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Notes et page du PDF' })).toHaveAttribute('data-fill', 'true')
    })

    it('propose « ＋ Grille » en haut dès qu’un PDF est ouvert, et nulle part ailleurs', async () => {
      await openWithPdf()
      const chips = screen.getByRole('group', { name: 'Grilles du patron' })
      expect(within(chips).getByRole('button', { name: 'Ajouter une grille' })).toBeEnabled()
      const notes = screen.getByRole('region', { name: 'Notes et page du PDF' })
      expect(within(notes).queryByRole('button', { name: /grille/i })).not.toBeInTheDocument()
    })

    it('on gribouille dans chaque fenêtre, sans cacher l’autre : un trait du haut n’apparaît pas en bas, et inversement', async () => {
      const documents = new MemoryDocumentRepository()
      const { user } = await openWithPdf(1, documents)
      await addGrid(user)
      const zone = await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      const notes = screen.getByRole('region', { name: 'Notes et page du PDF' })
      await waitFor(() => expect(within(zone).getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())
      await waitFor(() => expect(within(notes).getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())

      const scribble = (surface: HTMLElement) => {
        fireEvent.pointerDown(surface, { pointerId: 1, clientX: 150, clientY: 200, button: 0 })
        fireEvent.pointerMove(surface, { pointerId: 1, clientX: 220, clientY: 260 })
        fireEvent.pointerUp(surface, { pointerId: 1, clientX: 220, clientY: 260 })
      }

      await user.click(screen.getByRole('button', { name: 'Dessiner sur la grille' }))
      scribble(within(zone).getByTestId('notes-surface'))
      await user.click(within(zone).getByRole('button', { name: 'Terminer le dessin' }))
      await user.click(within(notes).getByRole('button', { name: 'Options des notes' }))
      await user.click(within(notes).getByRole('menuitem', { name: /Dessiner sur la page/ }))
      scribble(within(notes).getByTestId('notes-surface'))
      await user.click(within(notes).getByRole('button', { name: 'Terminer le dessin' }))

      await waitFor(async () => {
        const [doc] = await documents.listByProject('ecrit')
        const strokes = await documents.listStrokes(doc?.id ?? '')
        expect(strokes.map((stroke) => stroke.zone).sort()).toEqual(['notes', 'zone'])
      })
      expect(within(zone).getByTestId('notes-surface').querySelectorAll('.notes-ink path')).toHaveLength(1)
      expect(within(notes).getByTestId('notes-surface').querySelectorAll('.notes-ink path')).toHaveLength(1)
    })

    it('le crayon, à côté de la liste des grilles, ouvre et referme les outils ; 🪄 arrête le dessin (retour QA)', async () => {
      const { user } = await openWithPdf(1)
      expect(screen.queryByRole('button', { name: 'Dessiner sur la grille' })).not.toBeInTheDocument()
      await addGrid(user)
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      const pencil = screen.getByRole('button', { name: 'Dessiner sur la grille' })
      const tools = () => screen.queryByRole('toolbar', { name: 'Outils de dessin' })

      await user.click(pencil)
      expect(pencil).toHaveAttribute('aria-pressed', 'true')
      expect(tools()).toBeInTheDocument()
      await user.click(pencil)
      expect(pencil).toHaveAttribute('aria-pressed', 'false')
      expect(tools()).not.toBeInTheDocument()

      await user.click(pencil)
      await user.keyboard('{Escape}')
      expect(tools()).not.toBeInTheDocument()

      await user.click(pencil)
      await user.click(screen.getByRole('button', { name: 'Marqueurs magiques' }))
      expect(tools()).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Marqueurs magiques' }))
      expect(screen.getByRole('button', { name: 'Dessiner sur la grille' })).toHaveAttribute('aria-pressed', 'false')
      expect(tools()).not.toBeInTheDocument()
    })

    it('changer de grille referme les outils : un appui place la colonne, il ne trace pas un point', async () => {
      const { user } = await openWithPdf(1)
      await addGrid(user)
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await addGrid(user, 'Ajouter une grille')
      await user.click(screen.getByRole('button', { name: 'Dessiner sur la grille' }))
      expect(screen.getByRole('toolbar', { name: 'Outils de dessin' })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Grille 2' }))
      await screen.findByRole('region', { name: 'Grille suivie : Grille 2' })
      expect(screen.queryByRole('toolbar', { name: 'Outils de dessin' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Dessiner sur la grille' })).toHaveAttribute('aria-pressed', 'false')
    })

    it('chaque grille garde ses gribouillis : un trait fait sur l’une ne se retrouve pas sur l’autre', async () => {
      const documents = new MemoryDocumentRepository()
      const { user } = await openWithPdf(1, documents)
      await addGrid(user)
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await addGrid(user, 'Ajouter une grille')
      const inkPaths = () => screen.getByRole('region', { name: /Grille suivie/ }).querySelectorAll('.notes-ink path').length

      // Sur la grille 1 : un trait.
      const first = await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await waitFor(() => expect(within(first).getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())
      await user.click(screen.getByRole('button', { name: 'Dessiner sur la grille' }))
      const surface = within(first).getByTestId('notes-surface')
      fireEvent.pointerDown(surface, { pointerId: 1, clientX: 150, clientY: 200, button: 0 })
      fireEvent.pointerMove(surface, { pointerId: 1, clientX: 220, clientY: 260 })
      fireEvent.pointerUp(surface, { pointerId: 1, clientX: 220, clientY: 260 })
      await user.click(within(first).getByRole('button', { name: 'Terminer le dessin' }))
      await waitFor(() => expect(inkPaths()).toBe(1))

      // La grille 2 est vierge ; le trait est enregistré avec la grille 1.
      await user.click(await screen.findByRole('button', { name: 'Grille 2' }))
      const second = await screen.findByRole('region', { name: 'Grille suivie : Grille 2' })
      await waitFor(() => expect(within(second).getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())
      expect(inkPaths()).toBe(0)
      await waitFor(async () => {
        const [doc] = await documents.listByProject('ecrit')
        const strokes = await documents.listStrokes(doc?.id ?? '')
        expect(strokes).toHaveLength(1)
        expect(strokes[0]?.gridId).toBeTruthy()
      })

      // Revenue sur la grille 1, son trait est toujours là.
      await user.click(await screen.findByRole('button', { name: 'Grille 1' }))
      await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await waitFor(() => expect(inkPaths()).toBe(1))
    })

    it('ne propose pas de grille avant d’avoir un PDF', async () => {
      await openWritten()
      expect(screen.queryByRole('button', { name: 'Ajouter une grille' })).not.toBeInTheDocument()
    })

    it('déplace la colonne en touchant une case du conteneur', async () => {
      const { user, repository } = await openWithPdf()
      await addGrid(user)
      const zone = await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
      await waitFor(() => expect(within(zone).getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())
      tapCenterOf(zone)
      await waitFor(async () => expect((await repository.get('ecrit'))?.tracker.stitch).toBeGreaterThan(1))
    })

    describe('marqueurs magiques sur une grille du PDF', () => {
      it('n’apparaissent qu’avec une grille suivie', async () => {
        await openWithPdf()
        expect(screen.queryByRole('button', { name: 'Marqueurs magiques' })).not.toBeInTheDocument()
      })

      it('ouvrent la palette à la place des notes ; toucher une case la colore, retoucher l’enlève', async () => {
        const { user, repository } = await openWithPdf()
        await addGrid(user)
        const zone = await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
        await user.click(screen.getByRole('button', { name: 'Marqueurs magiques' }))
        expect(screen.getByRole('group', { name: 'Couleurs' })).toBeInTheDocument()
        expect(screen.queryByRole('region', { name: 'Notes et page du PDF' })).not.toBeInTheDocument()
        await waitFor(() => expect(within(zone).getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())

        tapCenterOf(zone)
        await waitFor(async () => {
          const marks = (await repository.get('ecrit'))?.pageGrids?.[0]?.marks
          expect(Object.keys(marks ?? {})).toHaveLength(1)
          expect(Object.values(marks ?? {})[0]).toBe('#d9663f')
        })
        tapCenterOf(zone)
        await waitFor(async () => expect((await repository.get('ecrit'))?.pageGrids?.[0]).not.toHaveProperty('marks'))
      })

      it('reconnaissent les cases semblables à la case touchée : une proposition, colorée seulement une fois validée', async () => {
        const white = { width: 100, height: 100, data: new Uint8ClampedArray(100 * 100 * 4).fill(255) }
        vi.mocked(renderPageImage).mockResolvedValue(white)
        const { user, repository } = await openWithPdf()
        await addGrid(user)
        const zone = await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
        await user.click(screen.getByRole('button', { name: 'Marqueurs magiques' }))
        await waitFor(() => expect(within(zone).getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())
        expect(screen.queryByRole('button', { name: /Reconnaître les cases semblables/ })).not.toBeInTheDocument()

        tapCenterOf(zone)
        await user.click(await screen.findByRole('button', { name: /Reconnaître les cases semblables/ }))
        expect(await screen.findByRole('status', { name: 'Cases trouvées' })).toHaveTextContent('80 cases trouvées')
        expect(zone.querySelectorAll('.grid-proposal')).toHaveLength(80)
        // Rien n'est enregistré avant de valider : seule la case touchée est colorée.
        expect(Object.keys((await repository.get('ecrit'))?.pageGrids?.[0]?.marks ?? {})).toHaveLength(1)

        // Toucher une case de la proposition la retire (au lieu de la colorer).
        tapCenterOf(zone)
        expect(await screen.findByRole('status', { name: 'Cases trouvées' })).toHaveTextContent('79 cases trouvées')
        expect(Object.keys((await repository.get('ecrit'))?.pageGrids?.[0]?.marks ?? {})).toHaveLength(1)

        await user.click(screen.getByRole('button', { name: 'Colorier en orange' }))
        await waitFor(async () => expect(Object.keys((await repository.get('ecrit'))?.pageGrids?.[0]?.marks ?? {})).toHaveLength(80))
        expect(screen.queryByRole('status', { name: 'Cases trouvées' })).not.toBeInTheDocument()
        vi.mocked(renderPageImage).mockResolvedValue(null)
      })

      it('gardent leur opacité, couleur par couleur, sur la grille et après enregistrement (retour QA)', async () => {
        const { user, repository } = await openWithPdf()
        await addGrid(user)
        const zone = await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
        await user.click(screen.getByRole('button', { name: 'Marqueurs magiques' }))
        await waitFor(() => expect(within(zone).getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())
        tapCenterOf(zone)
        await waitFor(() => expect(zone.querySelector('.grid-mark')).toBeInTheDocument())
        await user.click(screen.getByRole('button', { name: 'Moins opaque' }))
        await waitFor(() => expect(zone.querySelector('.grid-mark')).toHaveAttribute('fill-opacity', '0.9'))
        await waitFor(async () => expect((await repository.get('ecrit'))?.markOpacity).toEqual({ '#d9663f': 90 }))
      })

      it('changent de couleur, cachent les nombres et effacent une couleur, le tout enregistré', async () => {
        const { user, repository } = await openWithPdf()
        await addGrid(user)
        const zone = await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
        await user.click(screen.getByRole('button', { name: 'Marqueurs magiques' }))
        await user.click(screen.getByRole('button', { name: 'Couleur Vert sapin' }))
        await waitFor(() => expect(within(zone).getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())
        tapCenterOf(zone)
        await waitFor(async () => expect(Object.values((await repository.get('ecrit'))?.pageGrids?.[0]?.marks ?? {})).toEqual(['#2f5d62']))

        await user.click(screen.getByRole('checkbox', { name: /nombre de cases/ }))
        await waitFor(async () => expect((await repository.get('ecrit'))?.showRunCounts).toBe(false))

        await user.click(screen.getByRole('button', { name: 'Tout effacer (Vert sapin)' }))
        await waitFor(async () => expect((await repository.get('ecrit'))?.pageGrids?.[0]).not.toHaveProperty('marks'))
      })

      it('colorent aussi une autre grille que la suivie, sans la suivre', async () => {
        const { user, repository } = await openWithPdf()
        await addGrid(user)
        await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
        await addGrid(user, 'Ajouter une grille')
        await user.click(screen.getByRole('button', { name: 'Marqueurs magiques' }))
        const picker = screen.getByRole('group', { name: 'Grille à colorier' })
        await user.click(within(picker).getByRole('button', { name: 'Grille 2' }))
        const zone = await screen.findByRole('region', { name: 'Grille à colorier : Grille 2' })
        await waitFor(() => expect(within(zone).getByTestId('notes-surface').querySelector('.notes-page')).toBeInTheDocument())
        tapCenterOf(zone)
        await waitFor(async () => {
          const saved = await repository.get('ecrit')
          expect(Object.keys(saved?.pageGrids?.[1]?.marks ?? {})).toHaveLength(1)
          expect(saved?.pageGrids?.[0]).not.toHaveProperty('marks')
          expect(saved?.activeGridId).toBe(saved?.pageGrids?.[0]?.id)
        })
      })

      it('se referment avec « Terminer » : les notes reviennent', async () => {
        const { user } = await openWithPdf()
        await addGrid(user)
        await screen.findByRole('region', { name: 'Grille suivie : Grille 1' })
        await user.click(screen.getByRole('button', { name: 'Marqueurs magiques' }))
        await user.click(screen.getByRole('button', { name: 'Terminer' }))
        expect(screen.getByRole('region', { name: 'Notes et page du PDF' })).toBeInTheDocument()
      })
    })
  })

  describe('sans nombre de rangs', () => {
    async function openOpen(row = 1) {
      const repository = new MemoryProjectRepository()
      const open = createWrittenProject({ id: 'ouvert', name: 'Chaussettes', sections: [], now: 5000 })
      await repository.save({ ...open, tracker: { ...open.tracker, row } })
      const user = userEvent.setup()
      renderTracker(repository)
      await screen.findByRole('heading', { name: /Rang/ })
      return { user, repository }
    }

    it('affiche le rang sans total, et « Rang suivant » n’est jamais grisé', async () => {
      const { user, repository } = await openOpen(999)
      expect(screen.getByRole('heading', { name: 'Rang 999' })).not.toHaveTextContent('/')
      expect(screen.getByRole('status', { name: 'Position dans le patron' })).toHaveTextContent(/^Rang 999$/)
      await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
      expect(screen.getByRole('heading', { name: 'Rang 1000' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Rang suivant/ })).toBeEnabled()
      await waitFor(async () => expect((await repository.get('ouvert'))?.tracker.row).toBe(1000))
    })

    it('reçoit un total plus tard, depuis ✎', async () => {
      const { user, repository } = await openOpen(3)
      await user.click(screen.getByRole('button', { name: 'Modifier le projet' }))
      await user.type(screen.getByLabelText('Rangs de la section 1'), '80')
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
      expect(await screen.findByRole('heading', { name: /Rang 3/ })).toHaveTextContent('/ 80')
      await waitFor(async () => expect((await repository.get('ouvert'))?.tracker.totalRows).toBe(80))
    })
  })

  it('garde les compteurs et la zone du PDF', async () => {
    await openWritten()
    expect(screen.getByRole('region', { name: 'Compteurs' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Notes et page du PDF' })).toHaveAttribute('data-fill', 'true')
  })
})

describe('<Tracker /> — projets', () => {
  it('renomme un projet à grille, sans toucher à ses sections ni à son rang', async () => {
    const { user, repository } = await setup()
    await user.click(screen.getByRole('button', { name: 'Rang suivant ＋' }))
    await user.click(screen.getByRole('button', { name: 'Modifier le projet' }))
    expect(screen.queryByRole('button', { name: 'Ajouter une section' })).not.toBeInTheDocument()
    await user.clear(screen.getByLabelText('Nom du projet'))
    await user.type(screen.getByLabelText('Nom du projet'), 'Bonnet')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(async () => expect((await repository.list())[0]).toMatchObject({ name: 'Bonnet', tracker: { row: 2 } }))
  })

  it('ouvre le projet demandé plutôt que le plus récent', async () => {
    const repository = new MemoryProjectRepository()
    await repository.save(createProject({ id: 'vieux', name: 'Ancien', totalRows: 30, totalStitches: 10, now: 1 }))
    await repository.save(writtenProject())
    render(<Tracker repository={repository} documentRepository={new MemoryDocumentRepository()} pdfEngine={fakePdfEngine()} projectId="vieux" />)
    expect(await screen.findByRole('heading', { name: /Rang 1/ })).toHaveTextContent('/ 30')
  })

  it('renvoie à la liste des projets', async () => {
    const onShowProjects = vi.fn()
    const user = userEvent.setup()
    render(
      <Tracker
        repository={new MemoryProjectRepository()}
        documentRepository={new MemoryDocumentRepository()}
        pdfEngine={fakePdfEngine()}
        onShowProjects={onShowProjects}
      />,
    )
    await screen.findByRole('heading', { name: /Rang/ })
    await user.click(screen.getByRole('button', { name: 'Mes projets' }))
    expect(onShowProjects).toHaveBeenCalledOnce()
  })

  it('communique le projet affiché, pour que la liste le marque comme ouvert', async () => {
    const onProjectLoaded = vi.fn()
    render(
      <Tracker
        repository={new MemoryProjectRepository()}
        documentRepository={new MemoryDocumentRepository()}
        pdfEngine={fakePdfEngine()}
        onProjectLoaded={onProjectLoaded}
      />,
    )
    await screen.findByRole('heading', { name: /Rang/ })
    await waitFor(() => expect(onProjectLoaded).toHaveBeenCalledWith(expect.any(String), 'Projet de démonstration'))
  })
})
