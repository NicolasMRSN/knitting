import { useCallback, useEffect, useState } from 'react'
import { createDocument, type DocumentRepository, type PatternDocument } from '../../domain/documents'
import type { PdfDocumentHandle, PdfEngine } from './pdfEngine'

export type PdfStatus = 'idle' | 'loading' | 'ready' | 'error'

const NOT_READABLE = "Ce fichier n'est pas un PDF lisible."
const NOT_SAVED = "Impossible d'enregistrer ce PDF : l'espace de stockage est peut-être plein."
const CANNOT_OPEN = "Impossible d'ouvrir ce PDF."
const LIST_FAILED = 'Impossible de lire les PDF de ce projet : le stockage est peut-être indisponible.'
const FILE_UNREADABLE = 'Impossible de lire ce fichier.'

interface UsePatternPdfOptions {
  readonly projectId: string | undefined
  readonly repository: DocumentRepository
  readonly engine: PdfEngine
  /** Change quand les PDF du dépôt ont été modifiés ailleurs (importation d'une sauvegarde) : on les relit. */
  readonly revision?: number
}

export interface PatternPdf {
  readonly documents: readonly PatternDocument[]
  /** Le PDF affiché : celui qu'on a choisi, sinon le dernier ajouté (tricot mystère : le plus récent). */
  readonly selected: PatternDocument | undefined
  readonly handle: PdfDocumentHandle | null
  readonly status: PdfStatus
  readonly error: string | null
  readonly select: (id: string) => void
  readonly addFile: (file: File) => Promise<void>
}

/** Les PDF d'un projet : liste, PDF ouvert (libéré dès qu'on le quitte) et ajout depuis un fichier. */
export function usePatternPdf({ projectId, repository, engine, revision = 0 }: UsePatternPdfOptions): PatternPdf {
  const [documents, setDocuments] = useState<readonly PatternDocument[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<{ readonly id: string; readonly handle: PdfDocumentHandle | null } | null>(null)
  const [addError, setAddError] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)

  const selected = documents.find((document) => document.id === selectedId) ?? documents.at(-1)
  const selectedKey = selected?.id

  useEffect(() => {
    if (projectId === undefined) return
    let cancelled = false
    repository.listByProject(projectId).then(
      (list) => {
        if (cancelled) return
        setListError(null)
        setDocuments(list)
      },
      () => {
        if (!cancelled) setListError(LIST_FAILED)
      },
    )
    return () => {
      cancelled = true
    }
  }, [projectId, repository, revision])

  useEffect(() => {
    if (selectedKey === undefined) return
    let cancelled = false
    let opened: PdfDocumentHandle | undefined
    void (async () => {
      try {
        const data = await repository.data(selectedKey)
        if (!data) throw new Error('PDF absent du stockage')
        const handle = await engine.open(data)
        if (cancelled) return handle.destroy()
        opened = handle
        setLoaded({ id: selectedKey, handle })
      } catch {
        if (!cancelled) setLoaded({ id: selectedKey, handle: null })
      }
    })()
    return () => {
      cancelled = true
      opened?.destroy()
      // Ce handle vient d'être libéré : ne pas le laisser passer pour « prêt » si on revient à ce PDF.
      setLoaded((previous) => (previous?.id === selectedKey ? null : previous))
    }
  }, [selectedKey, repository, engine])

  const addFile = useCallback(
    async (file: File) => {
      if (projectId === undefined) return
      setAddError(null)
      let data: ArrayBuffer
      try {
        data = await file.arrayBuffer()
      } catch {
        return setAddError(FILE_UNREADABLE)
      }
      let pageCount: number
      try {
        const probe = await engine.open(data)
        pageCount = probe.pageCount
        probe.destroy()
      } catch {
        return setAddError(NOT_READABLE)
      }
      const document = createDocument({
        id: crypto.randomUUID(),
        projectId,
        fileName: file.name,
        pageCount,
        now: Date.now(),
      })
      try {
        await repository.add(document, data)
      } catch {
        return setAddError(NOT_SAVED)
      }
      setDocuments((previous) => [...previous, document])
      setSelectedId(document.id)
    },
    [projectId, repository, engine],
  )

  const status: PdfStatus =
    selected === undefined ? 'idle' : loaded?.id !== selected.id ? 'loading' : loaded.handle ? 'ready' : 'error'
  const handle = status === 'ready' ? (loaded?.handle ?? null) : null
  const error = addError ?? listError ?? (status === 'error' ? CANNOT_OPEN : null)

  return { documents, selected, handle, status, error, select: setSelectedId, addFile }
}
