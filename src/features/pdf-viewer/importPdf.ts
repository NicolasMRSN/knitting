import { createDocument, type DocumentRepository, type PatternDocument } from '../../domain/documents'
import type { PdfEngine } from './pdfEngine'

const NOT_READABLE = "Ce fichier n'est pas un PDF lisible."
const NOT_SAVED = "Impossible d'enregistrer ce PDF : l'espace de stockage est peut-être plein."
const FILE_UNREADABLE = 'Impossible de lire ce fichier.'

export type ImportPdfResult =
  | { readonly ok: true; readonly document: PatternDocument }
  | { readonly ok: false; readonly error: string }

interface ImportPdfOptions {
  readonly file: File
  readonly projectId: string
  readonly repository: DocumentRepository
  readonly engine: PdfEngine
}

/**
 * Ajoute un PDF à un projet : le fichier est lu, vérifié en l'ouvrant (c'est aussi ce qui donne son
 * nombre de pages) puis enregistré tel quel. Rien n'est écrit si l'une des étapes échoue.
 */
export async function importPdf({ file, projectId, repository, engine }: ImportPdfOptions): Promise<ImportPdfResult> {
  let data: ArrayBuffer
  try {
    data = await file.arrayBuffer()
  } catch {
    return { ok: false, error: FILE_UNREADABLE }
  }
  let pageCount: number
  try {
    const probe = await engine.open(data)
    pageCount = probe.pageCount
    probe.destroy()
  } catch {
    return { ok: false, error: NOT_READABLE }
  }
  const document = createDocument({ id: crypto.randomUUID(), projectId, fileName: file.name, pageCount, now: Date.now() })
  try {
    await repository.add(document, data)
  } catch {
    return { ok: false, error: NOT_SAVED }
  }
  return { ok: true, document }
}
