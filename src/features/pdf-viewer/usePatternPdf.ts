import { useCallback, useEffect, useState } from 'react'
import type { DocumentRepository, PatternDocument } from '../../domain/documents'
import { importPdf } from './importPdf'
import type { PdfDocumentHandle, PdfEngine } from './pdfEngine'

export type PdfStatus = 'idle' | 'loading' | 'ready' | 'error'

const CANNOT_OPEN = "Impossible d'ouvrir ce PDF."
const REMOVE_FAILED = 'Impossible de retirer ce PDF.'
const LIST_FAILED ='Impossible de lire les PDF de ce projet : le stockage est peut-être indisponible.'

interface UsePatternPdfOptions {
  readonly projectId: string | undefined
  readonly repository: DocumentRepository
  readonly engine: PdfEngine
  /** Change quand les PDF du dépôt ont été modifiés ailleurs (importation d'une sauvegarde) : on les relit. */
  readonly revision?: number
  /** PDF à ouvrir de préférence (celui regardé la dernière fois) ; ignoré s'il n'est plus là. */
  readonly preferredId?: string | undefined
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
  /** Retire le PDF du stockage (avec ses notes et ses gribouillis) ; `false` si le stockage a refusé. */
  readonly removeFile: (id: string) => Promise<boolean>
}

/** Les PDF d'un projet : liste, PDF ouvert (libéré dès qu'on le quitte) et ajout depuis un fichier. */
export function usePatternPdf({ projectId, repository, engine, revision = 0, preferredId }: UsePatternPdfOptions): PatternPdf {
  const [documents, setDocuments] = useState<readonly PatternDocument[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<{ readonly id: string; readonly handle: PdfDocumentHandle | null } | null>(null)
  const [addError, setAddError] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)

  const selected =
    documents.find((document) => document.id === selectedId) ?? documents.find((document) => document.id === preferredId) ?? documents.at(-1)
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
      const result = await importPdf({ file, projectId, repository, engine })
      if (!result.ok) return setAddError(result.error)
      setDocuments((previous) => [...previous, result.document])
      setSelectedId(result.document.id)
    },
    [projectId, repository, engine],
  )

  const removeFile = useCallback(
    async (id: string) => {
      setAddError(null)
      try {
        await repository.remove(id)
      } catch {
        setAddError(REMOVE_FAILED)
        return false
      }
      setDocuments((previous) => previous.filter((document) => document.id !== id))
      return true
    },
    [repository],
  )

  const status: PdfStatus =
    selected === undefined ? 'idle' : loaded?.id !== selected.id ? 'loading' : loaded.handle ? 'ready' : 'error'
  const handle = status === 'ready' ? (loaded?.handle ?? null) : null
  const error = addError ?? listError ?? (status === 'error' ? CANNOT_OPEN : null)

  return { documents, selected, handle, status, error, select: setSelectedId, addFile, removeFile }
}
