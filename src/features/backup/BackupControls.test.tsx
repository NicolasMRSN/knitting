import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseBackup, serializeBackup } from '../../data/backup'
import { MemoryProjectRepository } from '../../data/memoryProjectRepository'
import { createProject, type Project } from '../../domain/projects'
import { BackupControls } from './BackupControls'

const mine: Project = createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })

async function setup(local: readonly Project[] = [mine]) {
  const repository = new MemoryProjectRepository()
  await repository.saveMany(local)
  const onImported = vi.fn()
  const user = userEvent.setup()
  render(<BackupControls repository={repository} project={local[0] ?? mine} onImported={onImported} />)
  return { repository, onImported, user }
}

const upload = (user: ReturnType<typeof userEvent.setup>, text: string, name = 'sauvegarde.json') =>
  user.upload(screen.getByLabelText('Fichier de sauvegarde'), new File([text], name, { type: 'application/json' }))

describe('<BackupControls />', () => {
  let createObjectURL: ReturnType<typeof vi.fn>
  let click: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    createObjectURL = vi.fn(() => 'blob:fake')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }))
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  })
  afterEach(() => {
    click.mockRestore()
    vi.unstubAllGlobals()
  })

  it('exporte une sauvegarde JSON datée avec tous les projets', async () => {
    const { user } = await setup()
    await user.click(screen.getByRole('button', { name: 'Exporter une sauvegarde' }))
    await waitFor(() => expect(click).toHaveBeenCalledOnce())
    const blob = createObjectURL.mock.calls[0]?.[0] as Blob
    const parsed = parseBackup(await blob.text())
    expect(parsed).toEqual({ ok: true, projects: [mine] })
    expect(screen.getByRole('status')).toHaveTextContent(/Sauvegarde exportée/)
  })

  it('importe une sauvegarde valide, la fusionne et affiche le bilan', async () => {
    const { user, repository, onImported } = await setup()
    const other = { ...mine, id: 'p2', name: 'Bonnet', updatedAt: 9000 }
    await upload(user, serializeBackup([other], 1))
    await waitFor(() => expect(onImported).toHaveBeenCalledOnce())
    expect(onImported.mock.calls[0]?.[0]).toEqual(other)
    expect(await repository.list()).toHaveLength(2)
    expect(screen.getByRole('status')).toHaveTextContent('1 projet ajouté')
  })

  it('garde la version locale quand elle est plus récente', async () => {
    const { user, repository } = await setup([{ ...mine, updatedAt: 5000 }])
    await upload(user, serializeBackup([{ ...mine, name: 'Vieux', updatedAt: 10 }], 1))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 conservé'))
    expect((await repository.get('p1'))?.name).toBe('Pull')
  })

  it('refuse un fichier invalide sans toucher aux projets', async () => {
    const { user, repository, onImported } = await setup()
    await upload(user, '{"pas":"une sauvegarde"}')
    expect(await screen.findByRole('alert')).toHaveTextContent(/pas une sauvegarde/)
    expect(onImported).not.toHaveBeenCalled()
    expect(await repository.list()).toEqual([mine])
  })

  it('refuse un fichier démesuré avant même de le lire', async () => {
    const { user } = await setup()
    const huge = new File(['x'], 'enorme.json', { type: 'application/json' })
    Object.defineProperty(huge, 'size', { value: 50_000_000 })
    await user.upload(screen.getByLabelText('Fichier de sauvegarde'), huge)
    expect(await screen.findByRole('alert')).toHaveTextContent(/trop volumineux/)
  })

  it("signale un échec d'export", async () => {
    const { user, repository } = await setup()
    vi.spyOn(repository, 'list').mockRejectedValue(new Error('IndexedDB bloquée'))
    await user.click(screen.getByRole('button', { name: 'Exporter une sauvegarde' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/exporter/i)
  })

  it("signale un échec d'enregistrement pendant l'import", async () => {
    const { user, repository, onImported } = await setup()
    vi.spyOn(repository, 'saveMany').mockRejectedValue(new Error('quota'))
    await upload(user, serializeBackup([{ ...mine, id: 'p2', updatedAt: 9 }], 1))
    expect(await screen.findByRole('alert')).toHaveTextContent(/importer/i)
    expect(onImported).not.toHaveBeenCalled()
  })

  it('ouvre le sélecteur de fichier avec le bouton Importer', async () => {
    const { user } = await setup()
    const input = screen.getByLabelText('Fichier de sauvegarde')
    const open = vi.spyOn(input, 'click').mockImplementation(() => undefined)
    await user.click(screen.getByRole('button', { name: 'Importer une sauvegarde' }))
    expect(open).toHaveBeenCalledOnce()
  })
})
