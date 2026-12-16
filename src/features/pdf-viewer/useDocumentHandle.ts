import { useEffect, useState } from 'react'
import type { DocumentRepository } from '../../domain/documents'
import type { PdfDocumentHandle, PdfEngine } from './pdfEngine'

export interface DocumentHandle {
  readonly handle: PdfDocumentHandle | null
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
}

interface UseDocumentHandleOptions {
  /** Le PDF à ouvrir ; absent : rien n'est ouvert. */
  readonly documentId: string | undefined
  readonly repository: DocumentRepository
  readonly engine: PdfEngine
  /** Change quand les PDF du dépôt ont été modifiés ailleurs (importation d'une sauvegarde). */
  readonly revision?: number
}

/**
 * Un PDF ouvert pour lui-même, libéré dès qu'on le quitte. La fenêtre de la grille suivie s'en sert : elle reste sur le PDF
 * de sa grille, quel que soit celui qu'on regarde dans les notes (en changer ou en ajouter un ne la recharge pas).
 */
export function useDocumentHandle({ documentId, repository, engine, revision = 0 }: UseDocumentHandleOptions): DocumentHandle {
  const [loaded, setLoaded] = useState<{ readonly id: string; readonly handle: PdfDocumentHandle | null } | null>(null)

  useEffect(() => {
    if (documentId === undefined) return
    let cancelled = false
    let opened: PdfDocumentHandle | undefined
    void (async () => {
      try {
        const data = await repository.data(documentId)
        if (!data) throw new Error('PDF absent du stockage')
        const handle = await engine.open(data)
        if (cancelled) return handle.destroy()
        opened = handle
        setLoaded({ id: documentId, handle })
      } catch {
        if (!cancelled) setLoaded({ id: documentId, handle: null })
      }
    })()
    return () => {
      cancelled = true
      opened?.destroy()
      setLoaded((previous) => (previous?.id === documentId ? null : previous))
    }
  }, [documentId, repository, engine, revision])

  if (documentId === undefined) return { handle: null, status: 'idle' }
  if (loaded?.id !== documentId) return { handle: null, status: 'loading' }
  return loaded.handle ? { handle: loaded.handle, status: 'ready' } : { handle: null, status: 'error' }
}
