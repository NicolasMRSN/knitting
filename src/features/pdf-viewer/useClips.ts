import { useCallback, useEffect, useRef, useState } from 'react'
import { createClip, renameClip, type Clip, type DocumentRepository, type Region } from '../../domain/documents'

const INVALID_REGION = 'Cette zone ne peut pas être enregistrée.'
const NOT_SAVED = "Impossible d'enregistrer cette capture : l'espace de stockage est peut-être plein."
const LIST_FAILED = 'Impossible de lire les captures de ce PDF : le stockage est peut-être indisponible.'
const NOT_UPDATED = "Impossible d'enregistrer cette modification."

const NONE: readonly Clip[] = []

interface UseClipsOptions {
  readonly documentId: string | undefined
  readonly repository: DocumentRepository
  /** Change quand les captures du dépôt ont été modifiées ailleurs (importation d'une sauvegarde) : on les relit. */
  readonly revision?: number
}

export interface NewClip {
  readonly page: number
  readonly region: Region
  /** Vide : « Note n » est choisi. */
  readonly name: string
}

export interface PatternClips {
  readonly clips: readonly Clip[]
  readonly error: string | null
  /** Enregistre une capture et la renvoie (pour l'afficher) ; `undefined` si elle n'a pas pu l'être. */
  readonly add: (clip: NewClip) => Promise<Clip | undefined>
  readonly rename: (id: string, name: string) => Promise<void>
  readonly remove: (id: string) => Promise<void>
}

const byCreation = (a: Clip, b: Clip): number => a.createdAt - b.createdAt

/** Ce qui est déjà en mémoire l'emporte sur ce que le dépôt vient de renvoyer (ajout fait pendant le chargement). */
function merge(stored: readonly Clip[], current: readonly Clip[]): readonly Clip[] {
  const byId = new Map(stored.map((clip) => [clip.id, clip]))
  for (const clip of current) byId.set(clip.id, clip)
  return [...byId.values()].sort(byCreation)
}

/**
 * Les captures de zone du PDF affiché : chargées avec lui, enregistrées à chaque action (règle 4 :
 * on ne perd jamais l'état de l'utilisateur). Un échec de stockage laisse l'état à l'écran inchangé.
 */
export function useClips({ documentId, repository, revision = 0 }: UseClipsOptions): PatternClips {
  const [loaded, setLoaded] = useState<{ readonly documentId: string; readonly clips: readonly Clip[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Le document affiché maintenant : une écriture lancée pour le précédent ne doit pas toucher à la liste du suivant.
  const currentDocumentId = useRef(documentId)
  useEffect(() => {
    currentDocumentId.current = documentId
  }, [documentId])

  // Jamais les captures du document précédent pendant que celles du suivant se chargent.
  const clips = loaded !== null && loaded.documentId === documentId ? loaded.clips : NONE

  useEffect(() => {
    if (documentId === undefined) return
    let cancelled = false
    repository.listClips(documentId).then(
      (stored) => {
        if (cancelled) return
        setLoaded((previous) => ({
          documentId,
          clips: merge(stored, previous?.documentId === documentId ? previous.clips : NONE),
        }))
      },
      () => {
        if (!cancelled) setError(LIST_FAILED)
      },
    )
    return () => {
      cancelled = true
    }
  }, [documentId, repository, revision])

  const commit = useCallback(
    (change: (previous: readonly Clip[]) => readonly Clip[]) => {
      if (documentId === undefined || currentDocumentId.current !== documentId) return
      setLoaded((previous) => ({
        documentId,
        clips: change(previous?.documentId === documentId ? previous.clips : NONE),
      }))
    },
    [documentId],
  )

  const add = async ({ page, region, name }: NewClip): Promise<Clip | undefined> => {
    if (documentId === undefined) return undefined
    let clip: Clip
    try {
      clip = createClip({ id: crypto.randomUUID(), documentId, name, page, region, existing: clips, now: Date.now() })
    } catch {
      setError(INVALID_REGION)
      return undefined
    }
    try {
      await repository.saveClip(clip)
    } catch {
      setError(NOT_SAVED)
      return undefined
    }
    setError(null)
    commit((previous) => [...previous, clip])
    return clip
  }

  const rename = async (id: string, name: string): Promise<void> => {
    const current = clips.find((clip) => clip.id === id)
    if (!current) return
    const renamed = renameClip(current, name)
    try {
      await repository.saveClip(renamed)
    } catch {
      return setError(NOT_UPDATED)
    }
    setError(null)
    commit((previous) => previous.map((clip) => (clip.id === id ? renamed : clip)))
  }

  const remove = async (id: string): Promise<void> => {
    try {
      await repository.removeClip(id)
    } catch {
      return setError(NOT_UPDATED)
    }
    setError(null)
    commit((previous) => previous.filter((clip) => clip.id !== id))
  }

  return { clips, error, add, rename, remove }
}
