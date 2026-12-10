import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseBackup, serializeBackup } from '../../data/backup'
import { MemoryDocumentRepository } from '../../data/memoryDocumentRepository'
import { MemoryProjectRepository } from '../../data/memoryProjectRepository'
import type { Clip, PatternDocument, Stroke } from '../../domain/documents'
import { createProject, type Project } from '../../domain/projects'
import { BackupControls } from './BackupControls'

const mine: Project = createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })
const pdf = (text: string): ArrayBuffer => new TextEncoder().encode(`%PDF-1.7 ${text}`).buffer
const chale: PatternDocument = { id: 'd1', projectId: 'p1', name: 'Châle', pageCount: 3, addedAt: 2000 }
const torsades: Clip = {
  id: 'c1',
  documentId: 'd1',
  name: 'Torsades',
  page: 2,
  region: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 },
  createdAt: 3000,
}
const cercle: Stroke = {
  id: 's1',
  documentId: 'd1',
  page: 2,
  kind: 'pen',
  size: 'medium',
  color: '#d3334f',
  points: [
    { x: 0.2, y: 0.2 },
    { x: 0.5, y: 0.4 },
  ],
  createdAt: 3500,
}

/** `displayed` : le projet à l'écran, éventuellement plus récent que la base (tap pas encore écrit). */
async function setup(local: readonly Project[] = [mine], displayed?: Project) {
  const repository = new MemoryProjectRepository()
  await repository.saveMany(local)
  const documentRepository = new MemoryDocumentRepository()
  const onImported = vi.fn()
  const onAttachmentsImported = vi.fn()
  const onAddPdf = vi.fn()
  const user = userEvent.setup()
  render(
    <BackupControls
      repository={repository}
      documentRepository={documentRepository}
      project={displayed ?? local[0] ?? mine}
      onImported={onImported}
      onAttachmentsImported={onAttachmentsImported}
      onAddPdf={onAddPdf}
    />,
  )
  return { repository, documentRepository, onImported, onAttachmentsImported, onAddPdf, user }
}

const upload = (user: ReturnType<typeof userEvent.setup>, text: string, name = 'sauvegarde.json') =>
  user.upload(screen.getByLabelText('Fichier à importer'), new File([text], name, { type: 'application/json' }))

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
    expect(parsed).toEqual({ ok: true, projects: [mine], documents: [], clips: [], strokes: [] })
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

  // Règle 4 : un tap fait pendant l'import ne doit jamais être écrasé par une version plus ancienne.
  it("n'écrit que les projets ajoutés ou mis à jour, jamais les autres", async () => {
    const { user, repository } = await setup()
    const saveMany = vi.spyOn(repository, 'saveMany')
    const other = { ...mine, id: 'p2', name: 'Bonnet', updatedAt: 9000 }
    await upload(user, serializeBackup([other, { ...mine, updatedAt: 500 }], 1))
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    expect(saveMany.mock.calls[0]?.[0]).toEqual([other])
  })

  it("compare avec le projet affiché, plus récent que la base, et ne l'écrase pas", async () => {
    const shown = { ...mine, updatedAt: 5000, tracker: { ...mine.tracker, row: 12 } }
    const { user, repository, onImported } = await setup([mine], shown)
    const saveMany = vi.spyOn(repository, 'saveMany')
    await upload(user, serializeBackup([{ ...mine, name: 'Fichier', updatedAt: 3000 }], 1))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 conservé'))
    expect(saveMany).not.toHaveBeenCalled()
    expect(onImported).not.toHaveBeenCalled()
    expect((await repository.get('p1'))?.tracker.row).toBe(mine.tracker.row)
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
    Object.defineProperty(huge, 'size', { value: 200_000_000 })
    await user.upload(screen.getByLabelText('Fichier à importer'), huge)
    expect(await screen.findByRole('alert')).toHaveTextContent(/trop volumineux/)
  })

  it('exporte aussi les PDF et les captures de zone des projets', async () => {
    const { user, documentRepository } = await setup()
    await documentRepository.add(chale, pdf('châle'))
    await documentRepository.saveClip(torsades)
    await user.click(screen.getByRole('button', { name: 'Exporter une sauvegarde' }))
    await waitFor(() => expect(click).toHaveBeenCalledOnce())
    const parsed = parseBackup(await (createObjectURL.mock.calls[0]?.[0] as Blob).text())
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.documents.map(({ document }) => document.id)).toEqual(['d1'])
    expect(parsed.clips).toEqual([torsades])
    expect(screen.getByRole('status')).toHaveTextContent('1 projet, 1 PDF')
  })

  it('restaure les PDF et les captures, prévient l’écran et affiche le bilan', async () => {
    const { user, documentRepository, onAttachmentsImported } = await setup()
    await upload(user, serializeBackup([mine], 1, { documents: [{ document: chale, data: pdf('châle') }], clips: [torsades], strokes: [] }))
    await waitFor(() => expect(onAttachmentsImported).toHaveBeenCalledOnce())
    expect((await documentRepository.listByProject('p1')).map((d) => d.id)).toEqual(['d1'])
    expect(await documentRepository.listClips('d1')).toEqual([torsades])
    expect(screen.getByRole('status')).toHaveTextContent('1 PDF ajouté, 1 capture ajoutée')
  })

  it('exporte les gribouillis avec leur PDF', async () => {
    const { user, documentRepository } = await setup()
    await documentRepository.add(chale, pdf('châle'))
    await documentRepository.saveStroke(cercle)
    await user.click(screen.getByRole('button', { name: 'Exporter une sauvegarde' }))
    await waitFor(() => expect(click).toHaveBeenCalledOnce())
    const parsed = parseBackup(await (createObjectURL.mock.calls[0]?.[0] as Blob).text())
    if (!parsed.ok) throw new Error(parsed.error)
    // Les traits d'avant les zones sont rangés dans les notes à la relecture.
    expect(parsed.strokes).toEqual([{ ...cercle, zone: 'notes' }])
  })

  it('restaure les gribouillis, prévient l’écran pour qu’il les relise et les compte', async () => {
    const { user, documentRepository, onAttachmentsImported } = await setup()
    await documentRepository.add(chale, pdf('châle'))
    await upload(user, serializeBackup([mine], 1, { documents: [{ document: chale, data: pdf('châle') }], clips: [], strokes: [cercle] }))
    await waitFor(() => expect(onAttachmentsImported).toHaveBeenCalledOnce())
    expect(await documentRepository.listStrokes('d1')).toEqual([{ ...cercle, zone: 'notes' }])
    expect(screen.getByRole('status')).toHaveTextContent('1 gribouillis ajouté')
  })

  it('ne prévient pas l’écran quand les PDF étaient déjà là', async () => {
    const { user, documentRepository, onAttachmentsImported } = await setup()
    await documentRepository.add(chale, pdf('châle'))
    await upload(user, serializeBackup([mine], 1, { documents: [{ document: chale, data: pdf('châle') }], clips: [], strokes: [] }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Sauvegarde importée'))
    expect(onAttachmentsImported).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).not.toHaveTextContent('PDF ajouté')
  })

  it('refuse une sauvegarde dont un PDF est corrompu, sans rien importer', async () => {
    const { user, repository, documentRepository, onAttachmentsImported } = await setup()
    const text = JSON.stringify({
      ...JSON.parse(serializeBackup([{ ...mine, id: 'p2' }], 1)),
      documents: [{ ...chale, projectId: 'p2', data: 'pas du base64 !' }],
    })
    await upload(user, text)
    expect(await screen.findByRole('alert')).toHaveTextContent(/PDF 1/)
    expect(await repository.list()).toEqual([mine])
    expect(await documentRepository.listByProject('p2')).toEqual([])
    expect(onAttachmentsImported).not.toHaveBeenCalled()
  })

  it("signale un échec d'enregistrement d'un PDF pendant l'import", async () => {
    const { user, documentRepository } = await setup()
    vi.spyOn(documentRepository, 'add').mockRejectedValue(new Error('quota'))
    await upload(user, serializeBackup([mine], 1, { documents: [{ document: chale, data: pdf('châle') }], clips: [], strokes: [] }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/PDF.*stockage/)
  })

  it('refuse d’exporter une sauvegarde qui ne pourrait pas être réimportée', async () => {
    const { user, documentRepository } = await setup()
    vi.spyOn(documentRepository, 'listByProject').mockResolvedValue([chale])
    vi.spyOn(documentRepository, 'data').mockResolvedValue(new ArrayBuffer(115_000_000))
    await user.click(screen.getByRole('button', { name: 'Exporter une sauvegarde' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/trop volumineuse/)
    expect(click).not.toHaveBeenCalled()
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
    const input = screen.getByLabelText('Fichier à importer')
    const open = vi.spyOn(input, 'click').mockImplementation(() => undefined)
    await user.click(screen.getByRole('button', { name: 'Importer un PDF ou une sauvegarde' }))
    expect(open).toHaveBeenCalledOnce()
  })

  it('accepte aussi un PDF : il part vers le patron, sans être pris pour une sauvegarde', async () => {
    const { user, onAddPdf, onImported } = await setup()
    const file = new File(['%PDF-1.7 patron'], 'patron.pdf', { type: 'application/pdf' })
    await user.upload(screen.getByLabelText('Fichier à importer'), file)
    expect(onAddPdf).toHaveBeenCalledWith(file)
    expect(onImported).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('reconnaît un PDF à son nom quand le navigateur ne donne pas son type', async () => {
    const { onAddPdf } = await setup()
    const user = userEvent.setup({ applyAccept: false })
    const file = new File(['%PDF-1.7 patron'], 'patron.PDF', { type: '' })
    await user.upload(screen.getByLabelText('Fichier à importer'), file)
    expect(onAddPdf).toHaveBeenCalledWith(file)
  })

  it('dit ce qu’il sait importer', async () => {
    await setup()
    expect(screen.getByLabelText('Fichier à importer')).toHaveAttribute('accept', expect.stringContaining('.pdf'))
    expect(screen.getByRole('button', { name: 'Importer un PDF ou une sauvegarde' })).toBeInTheDocument()
  })
})
