import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createStroke,
  lastStroke,
  type DocumentRepository,
  type InkKind,
  strokeZone,
  type InkPoint,
  type InkSize,
  type InkZone,
  type Stroke,
} from '../../domain/documents'

const INVALID_STROKE = 'Ce trait ne peut pas être enregistré.'
const NOT_SAVED = "Impossible d'enregistrer ce trait : l'espace de stockage est peut-être plein."
const LIST_FAILED = 'Impossible de lire les gribouillis de ce PDF : le stockage est peut-être indisponible.'
const NOT_UPDATED = "Impossible d'enregistrer cette modification."

const NONE: readonly Stroke[] = []

interface UseStrokesOptions {
  readonly documentId: string | undefined
  /** La zone dont on tient les traits : chacune ne voit, ne trace et n'efface que les siens. Les notes par défaut. */
  readonly zone?: InkZone
  /** La grille dont on tient les traits (zone `'zone'`) : chaque grille ne voit, ne trace et n'efface que les siens. */
  readonly gridId?: string
  /** Un trait d'avant les grilles (sans `gridId`) va à la première grille de sa page : vrai si c'est celle-ci. */
  readonly firstGridOnPage?: (page: number) => boolean
  readonly repository: DocumentRepository
  /** Change quand les traits du dépôt ont été modifiés ailleurs (importation d'une sauvegarde) : on les relit. */
  readonly revision?: number
}

export interface NewStroke {
  readonly page: number
  readonly kind: InkKind
  readonly size: InkSize
  readonly color: string
  readonly points: readonly InkPoint[]
}

export interface PatternInk {
  readonly strokes: readonly Stroke[]
  readonly error: string | null
  /** Ajoute un trait : visible tout de suite, retiré si le stockage refuse. `undefined` s'il n'a pas pu l'être. */
  readonly add: (stroke: NewStroke) => Promise<Stroke | undefined>
  readonly remove: (id: string) => Promise<void>
  /** Efface le dernier trait tracé sur la page ; sans effet sur une page vierge. */
  readonly undo: (page: number) => Promise<void>
  /** Efface tous les traits d'une page. */
  readonly clearPage: (page: number) => Promise<void>
}

/** Un trait de la fenêtre d'une grille : tracé sur elle, ou (trait d'avant les grilles) sur la première de sa page. */
const belongsToGrid = (stroke: Stroke, gridId: string, firstGridOnPage: ((page: number) => boolean) | undefined): boolean =>
  stroke.gridId === undefined ? (firstGridOnPage?.(stroke.page) ?? false) : stroke.gridId === gridId

const byCreation = (a: Stroke, b: Stroke): number => a.createdAt - b.createdAt

/** Ce qui est déjà en mémoire l'emporte sur ce que le dépôt vient de renvoyer (trait tracé pendant le chargement). */
function merge(stored: readonly Stroke[], current: readonly Stroke[]): readonly Stroke[] {
  const byId = new Map(stored.map((stroke) => [stroke.id, stroke]))
  for (const stroke of current) byId.set(stroke.id, stroke)
  return [...byId.values()].sort(byCreation)
}

/**
 * Les gribouillis du PDF affiché : chargés avec lui, enregistrés à chaque trait (règle 4 : on ne perd
 * jamais l'état de l'utilisateur). Un trait apparaît sans attendre le stockage, mais n'y reste pas
 * s'il n'a pas pu être gardé ; un effacement refusé laisse le trait à l'écran.
 */
export function useStrokes({ documentId, zone = 'notes', gridId, firstGridOnPage, repository, revision = 0 }: UseStrokesOptions): PatternInk {
  const [loaded, setLoaded] = useState<{ readonly documentId: string; readonly strokes: readonly Stroke[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Le document affiché maintenant : une écriture lancée pour le précédent ne doit pas toucher à la liste du suivant.
  const currentDocumentId = useRef(documentId)
  useEffect(() => {
    currentDocumentId.current = documentId
  }, [documentId])

  // Jamais les traits du document précédent pendant que ceux du suivant se chargent.
  const allStrokes = loaded !== null && loaded.documentId === documentId ? loaded.strokes : NONE
  const strokes = useMemo(
    () => allStrokes.filter((stroke) => strokeZone(stroke) === zone && (gridId === undefined || belongsToGrid(stroke, gridId, firstGridOnPage))),
    [allStrokes, zone, gridId, firstGridOnPage],
  )

  useEffect(() => {
    if (documentId === undefined) return
    let cancelled = false
    repository.listStrokes(documentId).then(
      (stored) => {
        if (cancelled) return
        setLoaded((previous) => ({
          documentId,
          strokes: merge(stored, previous?.documentId === documentId ? previous.strokes : NONE),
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
    (change: (previous: readonly Stroke[]) => readonly Stroke[]) => {
      if (documentId === undefined || currentDocumentId.current !== documentId) return
      setLoaded((previous) => ({
        documentId,
        strokes: change(previous?.documentId === documentId ? previous.strokes : NONE),
      }))
    },
    [documentId],
  )

  const add = async (draft: NewStroke): Promise<Stroke | undefined> => {
    if (documentId === undefined) return undefined
    let stroke: Stroke
    try {
      stroke = createStroke({ ...draft, id: crypto.randomUUID(), documentId, zone, ...(gridId ? { gridId } : {}), now: Date.now() })
    } catch {
      setError(INVALID_STROKE)
      return undefined
    }
    setError(null)
    commit((previous) => [...previous, stroke])
    try {
      await repository.saveStroke(stroke)
    } catch {
      commit((previous) => previous.filter((other) => other.id !== stroke.id))
      setError(NOT_SAVED)
      return undefined
    }
    return stroke
  }

  const remove = async (id: string): Promise<void> => {
    try {
      await repository.removeStroke(id)
    } catch {
      return setError(NOT_UPDATED)
    }
    setError(null)
    commit((previous) => previous.filter((stroke) => stroke.id !== id))
  }

  const undo = async (page: number): Promise<void> => {
    const last = lastStroke(strokes, page)
    if (last) await remove(last.id)
  }

  const clearPage = async (page: number): Promise<void> => {
    if (documentId === undefined) return
    const doomed = strokes.filter((stroke) => stroke.page === page)
    try {
      for (const stroke of doomed) await repository.removeStroke(stroke.id)
    } catch {
      // Ceux déjà retirés du stockage le sont aussi à l'écran : rien ne s'affiche sans être gardé.
      return setError(NOT_UPDATED)
    }
    setError(null)
    const gone = new Set(doomed.map((stroke) => stroke.id))
    commit((previous) => previous.filter((stroke) => !gone.has(stroke.id)))
  }

  return { strokes, error, add, remove, undo, clearPage }
}
