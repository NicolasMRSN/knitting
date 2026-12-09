import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryDocumentRepository } from '../../data/memoryDocumentRepository'
import { MemoryProjectRepository } from '../../data/memoryProjectRepository'
import { createDocument } from '../../domain/documents'
import { createProject, createSection, createWrittenProject, type Project } from '../../domain/projects'
import { fakePdfBytes } from '../pdf-viewer/fakePdfEngine'
import { ProjectsScreen } from './ProjectsScreen'

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('élément attendu')
  return value
}

const chart = (id: string, name: string, updatedAt: number, row = 7): Project => ({
  ...createProject({ id, name, totalRows: 48, totalStitches: 40, now: updatedAt }),
  tracker: { ...createProject({ id, name, totalRows: 48, totalStitches: 40, now: 0 }).tracker, row },
})

const written = (id: string, name: string, updatedAt: number, row: number): Project => {
  const base = createWrittenProject({
    id,
    name,
    sections: [createSection({ id: 's1', name: 'Bas devant', rows: 20 }), createSection({ id: 's2', name: 'Corps', rows: 100 })],
    now: updatedAt,
  })
  return { ...base, tracker: { ...base.tracker, row } }
}

async function setup(projects: readonly Project[], currentId: string | undefined = projects[0]?.id) {
  const repository = new MemoryProjectRepository()
  for (const project of projects) await repository.save(project)
  const documentRepository = new MemoryDocumentRepository()
  const callbacks = { onOpen: vi.fn(), onNew: vi.fn(), onClose: vi.fn() }
  const user = userEvent.setup()
  render(<ProjectsScreen repository={repository} documentRepository={documentRepository} currentId={currentId} {...callbacks} />)
  await screen.findByRole('heading', { name: 'Mes projets' })
  return { repository, documentRepository, user, ...callbacks }
}

describe('<ProjectsScreen />', () => {
  it('liste les projets, le plus récent en premier, avec où l’on en est', async () => {
    await setup([chart('a', 'Châle', 100, 7), written('b', 'Pull Skratstillet', 200, 32)], undefined)
    const items = await screen.findAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(must(items[0])).getByRole('heading', { name: 'Pull Skratstillet' })).toBeInTheDocument()
    expect(within(must(items[0])).getByText('Corps · rang 12 sur 100')).toBeInTheDocument()
    expect(within(must(items[0])).getByText('Patron écrit')).toBeInTheDocument()
    expect(within(must(items[1])).getByText('Rang 7 sur 48')).toBeInTheDocument()
    expect(within(must(items[1])).getByText('Grille')).toBeInTheDocument()
  })

  it('montre simplement le rang d’un patron sans nombre de rangs, sans barre de progression', async () => {
    const open = createWrittenProject({ id: 'o', name: 'Chaussettes', sections: [], now: 300 })
    await setup([{ ...open, tracker: { ...open.tracker, row: 14 } }], undefined)
    const item = must((await screen.findAllByRole('listitem'))[0])
    expect(within(item).getByText('Rang 14')).toBeInTheDocument()
    expect(item.querySelector('.project-bar')).toBeNull()
  })

  it('marque le projet ouvert, qui ne peut pas être supprimé ni rouvert', async () => {
    await setup([chart('a', 'Châle', 100), chart('b', 'Pull', 200)], 'b')
    const [current, other] = await screen.findAllByRole('listitem')
    expect(within(must(current)).getByText('Ouvert')).toBeInTheDocument()
    expect(within(must(current)).queryByRole('button')).not.toBeInTheDocument()
    expect(within(must(other)).getByRole('button', { name: 'Ouvrir Châle' })).toBeInTheDocument()
  })

  it('ouvre un projet d’un appui', async () => {
    const { user, onOpen } = await setup([chart('a', 'Châle', 100), chart('b', 'Pull', 200)], 'b')
    await user.click(await screen.findByRole('button', { name: 'Ouvrir Châle' }))
    expect(onOpen).toHaveBeenCalledWith('a')
  })

  it('propose un nouveau projet et se ferme', async () => {
    const { user, onNew, onClose } = await setup([chart('a', 'Châle', 100)])
    await user.click(screen.getByRole('button', { name: 'Nouveau projet' }))
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onNew).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('supprime un projet en deux appuis, avec son PDF', async () => {
    const { user, repository, documentRepository } = await setup([chart('a', 'Châle', 100), chart('b', 'Pull', 200)], 'b')
    await documentRepository.add(createDocument({ id: 'd1', projectId: 'a', fileName: 'chale.pdf', pageCount: 2, now: 1 }), fakePdfBytes(2))
    await user.click(await screen.findByRole('button', { name: 'Supprimer Châle' }))
    expect(await repository.get('a')).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Sûr ? Supprimer Châle' }))
    await waitFor(() => expect(screen.queryByText('Châle')).not.toBeInTheDocument())
    expect(await repository.get('a')).toBeUndefined()
    expect(await documentRepository.listByProject('a')).toEqual([])
  })

  it('désarme la confirmation quand on change d’avis', async () => {
    const { user, repository } = await setup([chart('a', 'Châle', 100), chart('b', 'Pull', 200)], 'b')
    await user.click(await screen.findByRole('button', { name: 'Supprimer Châle' }))
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.getByRole('button', { name: 'Supprimer Châle' })).toBeInTheDocument()
    expect(await repository.get('a')).toBeDefined()
  })

  it('annonce un échec de suppression et garde le projet', async () => {
    const { user, repository } = await setup([chart('a', 'Châle', 100), chart('b', 'Pull', 200)], 'b')
    repository.remove = () => Promise.reject(new Error('verrouillé'))
    await user.click(await screen.findByRole('button', { name: 'Supprimer Châle' }))
    await user.click(screen.getByRole('button', { name: 'Sûr ? Supprimer Châle' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/n’a pas abouti/)
    expect(screen.getByText('Châle')).toBeInTheDocument()
  })

  it('garde le focus sur le bouton quand il s’arme, puis sur le titre quand le projet est supprimé', async () => {
    const { user } = await setup([chart('a', 'Châle', 100), chart('b', 'Pull', 200)], 'b')
    const button = await screen.findByRole('button', { name: 'Supprimer Châle' })
    await user.click(button)
    expect(screen.getByRole('button', { name: 'Sûr ? Supprimer Châle' })).toBe(button)
    await user.click(button)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Mes projets' })).toHaveFocus())
  })

  it('relit le stockage après un échec : une partie a pu être effacée', async () => {
    const { user, repository, documentRepository } = await setup([chart('a', 'Châle', 100), chart('b', 'Pull', 200)], 'b')
    await documentRepository.add(createDocument({ id: 'd1', projectId: 'a', fileName: 'a.pdf', pageCount: 1, now: 1 }), fakePdfBytes(1))
    repository.remove = () => Promise.reject(new Error('verrouillé'))
    await user.click(await screen.findByRole('button', { name: 'Supprimer Châle' }))
    await user.click(screen.getByRole('button', { name: 'Sûr ? Supprimer Châle' }))
    await screen.findByRole('alert')
    expect(await documentRepository.listByProject('a')).toEqual([])
    expect(screen.getByText('Châle')).toBeInTheDocument()
  })

  it('annonce un stockage illisible', async () => {
    const repository = new MemoryProjectRepository()
    repository.list = () => Promise.reject(new Error('indisponible'))
    render(
      <ProjectsScreen
        repository={repository}
        documentRepository={new MemoryDocumentRepository()}
        currentId={undefined}
        onOpen={vi.fn()}
        onNew={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(/lire les projets/)
  })
})

describe('<ProjectsScreen /> — Ravelry et Dropbox', () => {
  afterEach(() => vi.restoreAllMocks())

  async function setupWith(extra: { onRavelry?: () => void; onDropbox?: () => void }) {
    const repository = new MemoryProjectRepository()
    const user = userEvent.setup()
    render(
      <ProjectsScreen
        repository={repository}
        documentRepository={new MemoryDocumentRepository()}
        currentId={undefined}
        onOpen={vi.fn()}
        onNew={vi.fn()}
        onClose={vi.fn()}
        {...extra}
      />,
    )
    await screen.findByRole('heading', { name: 'Mes projets' })
    return { user }
  }

  it('ne propose ni Ravelry ni Dropbox quand ils ne sont pas configurés', async () => {
    await setupWith({})
    expect(screen.queryByRole('button', { name: /Ravelry/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Dropbox/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Nécessite une connexion/)).not.toBeInTheDocument()
  })

  it('ouvre la recherche Ravelry et la sauvegarde Dropbox d’un appui', async () => {
    const onRavelry = vi.fn()
    const onDropbox = vi.fn()
    const { user } = await setupWith({ onRavelry, onDropbox })
    await user.click(screen.getByRole('button', { name: 'Trouver un patron sur Ravelry' }))
    await user.click(screen.getByRole('button', { name: 'Sauvegarde Dropbox' }))
    expect(onRavelry).toHaveBeenCalledOnce()
    expect(onDropbox).toHaveBeenCalledOnce()
    expect(screen.queryByText(/Nécessite une connexion/)).not.toBeInTheDocument()
  })

  it('grise les deux entrées hors ligne, avec la raison, et ne casse rien du reste', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const onRavelry = vi.fn()
    const { user } = await setupWith({ onRavelry, onDropbox: vi.fn() })
    const ravelry = screen.getByRole('button', { name: 'Trouver un patron sur Ravelry' })
    expect(ravelry).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Sauvegarde Dropbox' })).toBeDisabled()
    expect(screen.getByText('Nécessite une connexion')).toBeInTheDocument()
    await user.click(ravelry)
    expect(onRavelry).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Nouveau projet' })).toBeEnabled()
  })
})
