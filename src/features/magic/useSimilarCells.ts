import { useRef, useState } from 'react'
import { cellSignatures, compareCells, DEFAULT_TOLERANCE, markKey, similarCells, type CellSignature, type PageGrid } from '../../domain/pagegrid'
import type { PdfDocumentHandle } from '../pdf-viewer/pdfEngine'
import { renderPageImage } from '../pdf-viewer/pageImage'

/** Largeur du rendu comparé : de quoi lire des cases d'une quinzaine de pixels sur 80 colonnes. */
const COMPARE_WIDTH_PX = 1400

export type SimilarState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'searching' }
  /** La proposition : les cases à colorier si on valide (jamais enregistrées d'elles-mêmes, ADR-0007). */
  | { readonly phase: 'proposal'; readonly cells: readonly string[]; readonly tolerance: number }
  | { readonly phase: 'error' }

export interface SimilarCellsApi {
  /** La dernière case touchée (« rang,colonne »), celle à laquelle les autres sont comparées. */
  readonly picked: string | null
  readonly state: SimilarState
  readonly pick: (row: number, column: number) => void
  /** Compare toutes les cases à la case choisie et propose celles qui lui ressemblent. */
  readonly find: () => void
  readonly setTolerance: (tolerance: number) => void
  /** Ajoute ou retire une case de la proposition. */
  readonly toggle: (row: number, column: number) => void
  readonly cancel: () => void
}

interface Stored {
  readonly key: string
  readonly picked: string | null
  readonly signatures: ReadonlyMap<string, CellSignature> | null
  readonly state: SimilarState
}

/** La proposition ne vaut que pour cette grille, cette forme et cette page : en changer l'oublie. */
const keyOf = (grid: PageGrid): string => `${grid.id}:${grid.documentId}:${grid.page}:${grid.columns}x${grid.rows}`

/**
 * Reconnaissance des cases semblables sur une grille du PDF (🪄) : on touche une case, on cherche celles qui lui ressemblent (image
 * du PDF, hors ligne), on corrige la proposition à la main, puis on la valide ailleurs. Rien n'est coloré ici.
 */
export function useSimilarCells({ handle, grid }: { handle: PdfDocumentHandle | null; grid: PageGrid | undefined }): SimilarCellsApi {
  const [stored, setStored] = useState<Stored | null>(null)
  // Chaque recherche a un numéro : l'abandonner rend sa réponse en retard sans effet.
  const run = useRef(0)
  const key = grid ? keyOf(grid) : null
  const current = stored && stored.key === key ? stored : null
  const picked = current?.picked ?? null
  const state: SimilarState = current?.state ?? { phase: 'idle' }

  const update = (change: (previous: Stored) => Stored) =>
    setStored((previous) => (previous && previous.key === key ? change(previous) : previous))

  const pick = (row: number, column: number) => {
    if (!key) return
    setStored({ key, picked: markKey(row, column), signatures: null, state: { phase: 'idle' } })
  }

  const cancel = () => {
    run.current++
    update((previous) => ({ ...previous, state: { phase: 'idle' } }))
  }

  const find = () => {
    if (!handle || !grid || !key || picked === null) return
    const mine = ++run.current
    const target = picked
    update((previous) => ({ ...previous, state: { phase: 'searching' } }))
    renderPageImage(handle, grid.page, COMPARE_WIDTH_PX).then(
      (image) => {
        if (mine !== run.current) return
        if (!image) return update((previous) => ({ ...previous, state: { phase: 'error' } }))
        const signatures = cellSignatures(image, grid)
        update((previous) => ({
          ...previous,
          signatures,
          state: { phase: 'proposal', cells: similarCells(signatures, target, DEFAULT_TOLERANCE), tolerance: DEFAULT_TOLERANCE },
        }))
      },
      () => {
        if (mine === run.current) update((previous) => ({ ...previous, state: { phase: 'error' } }))
      },
    )
  }

  const setTolerance = (tolerance: number) => {
    if (state.phase !== 'proposal' || !current?.signatures || picked === null) return
    const cells = similarCells(current.signatures, picked, tolerance)
    update((previous) => ({ ...previous, state: { phase: 'proposal', cells, tolerance } }))
  }

  const toggle = (row: number, column: number) => {
    if (state.phase !== 'proposal') return
    const cell = markKey(row, column)
    const cells = state.cells.includes(cell) ? state.cells.filter((entry) => entry !== cell) : [...state.cells, cell]
    update((previous) => ({ ...previous, state: { ...state, cells: cells.sort(compareCells) } }))
  }

  return { picked, state, pick, find, setTolerance, toggle, cancel }
}
