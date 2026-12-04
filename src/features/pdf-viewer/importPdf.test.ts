import { describe, expect, it } from 'vitest'
import { MemoryDocumentRepository } from '../../data/memoryDocumentRepository'
import type { DocumentRepository } from '../../domain/documents'
import { fakePdfBytes, fakePdfEngine } from './fakePdfEngine'
import { importPdf } from './importPdf'

const file = (name: string, pages: number) => new File([fakePdfBytes(pages)], name, { type: 'application/pdf' })

function setup(repository: DocumentRepository = new MemoryDocumentRepository()) {
  return { repository, engine: fakePdfEngine() }
}

describe('importPdf', () => {
  it('enregistre le PDF dans le projet, avec son nombre de pages', async () => {
    const { repository, engine } = setup()
    const result = await importPdf({ file: file('chale.pdf', 3), projectId: 'p1', repository, engine })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.document).toMatchObject({ projectId: 'p1', pageCount: 3 })
    expect(await repository.listByProject('p1')).toHaveLength(1)
    expect(await repository.data(result.document.id)).toBeDefined()
  })

  it('refuse un fichier qui n’est pas un PDF lisible, sans rien enregistrer', async () => {
    const { repository, engine } = setup()
    const result = await importPdf({ file: file('photo.pdf', 0), projectId: 'p1', repository, engine })
    expect(result).toEqual({ ok: false, error: "Ce fichier n'est pas un PDF lisible." })
    expect(await repository.listByProject('p1')).toEqual([])
  })

  it('libère le PDF ouvert pour compter les pages', async () => {
    const { repository, engine } = setup()
    await importPdf({ file: file('a.pdf', 2), projectId: 'p1', repository, engine })
    expect(engine.handles[0]?.destroy).toHaveBeenCalled()
  })

  it('signale un fichier illisible', async () => {
    const { repository, engine } = setup()
    const broken = { name: 'a.pdf', arrayBuffer: () => Promise.reject(new Error('lecture')) } as unknown as File
    expect(await importPdf({ file: broken, projectId: 'p1', repository, engine })).toEqual({
      ok: false,
      error: 'Impossible de lire ce fichier.',
    })
  })

  it('signale un stockage qui refuse d’écrire', async () => {
    const { repository, engine } = setup()
    repository.add = () => Promise.reject(new Error('plein'))
    const result = await importPdf({ file: file('a.pdf', 2), projectId: 'p1', repository, engine })
    expect(result).toEqual({
      ok: false,
      error: "Impossible d'enregistrer ce PDF : l'espace de stockage est peut-être plein.",
    })
  })
})
