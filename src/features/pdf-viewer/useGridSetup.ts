import { useRef, useState } from 'react'
import { clampCount, DEFAULT_PROPOSAL, type GridProposal, type PageGrid } from '../../domain/pagegrid'
import type { PdfDocumentHandle } from './pdfEngine'
import { proposeGrid } from './proposeGrid'

const NOTHING_FOUND = 'Aucune grille trouvée : placez le cadre à la main.'
const ANALYSIS_FAILED = 'Impossible d’analyser la page : placez le cadre à la main.'

/** Le réglage à la main : le cadre, les colonnes et les rangs. `editingId` : on règle une grille déjà enregistrée (sinon, une nouvelle). */
export interface ManualSetup {
  readonly phase: 'manual'
  readonly proposal: GridProposal
  readonly notice: string | null
  readonly editingId: string | null
}

/** Où en est l'ajout ou le réglage d'une grille : on règle à la main, on cherche, ou on propose ce qu'on a trouvé (à valider). */
export type GridSetup =
  | ManualSetup
  | { readonly phase: 'detecting' }
  /** `back` : le réglage d'avant la recherche, que « Ignorer » retrouve. */
  | { readonly phase: 'proposal'; readonly proposal: GridProposal; readonly back: ManualSetup }

/** Ce qu'il faut pour créer une grille : le cadre et les comptes, rattachés à une page de PDF. */
export type NewGrid = GridProposal & { readonly documentId: string; readonly page: number }

interface Options {
  readonly handle: PdfDocumentHandle | null
  readonly documentId: string | undefined
  /** Page regardée : une nouvelle grille se rattache à elle. */
  readonly page: number
  readonly onCreate: (grid: NewGrid) => void
  readonly onUpdate: (id: string, change: GridProposal) => void
  readonly onRemove: (id: string) => void
  /** La détection ; injectable pour les tests. */
  readonly detect?: typeof proposeGrid | undefined
}

export interface GridSetupApi {
  /** `null` : rien en cours (et toujours `null` après un changement de PDF ou de page). */
  readonly setup: GridSetup | null
  /** Une nouvelle grille sur la page regardée : le cadre au milieu, à régler (ou à faire reconnaître). */
  readonly start: () => void
  /** Règle une grille déjà enregistrée ; l'état suit la page de cette grille. */
  readonly edit: (grid: PageGrid) => void
  readonly cancel: () => void
  /** Cherche le diagramme sur la page, à partir du réglage à la main. */
  readonly detectGrid: () => void
  /** De la proposition au réglage à la main, avec la proposition. */
  readonly correct: () => void
  /** Ignore la proposition : retour au réglage d'avant. */
  readonly dismiss: () => void
  readonly update: (proposal: GridProposal) => void
  readonly setCounts: (columns: number, rows: number) => void
  readonly save: () => void
  /** Retire la grille qu'on règle. */
  readonly remove: () => void
}

interface Stored {
  readonly key: string
  readonly documentId: string
  readonly page: number
  readonly setup: GridSetup
}

const keyOf = (documentId: string, page: number): string => `${documentId}:${page}`

/**
 * Ajout ou réglage d'une grille sur une page de PDF (ADR-0007) : la reconnaissance ne fait que proposer,
 * rien n'est enregistré avant « Utiliser ». L'état est rattaché au PDF et à la page : en changer l'oublie.
 */
export function useGridSetup({ handle, documentId, page, onCreate, onUpdate, onRemove, detect = proposeGrid }: Options): GridSetupApi {
  const [state, setState] = useState<Stored | null>(null)
  // Chaque recherche a un numéro : l'abandonner (ou en lancer une autre) rend la réponse en retard sans effet.
  const run = useRef(0)
  const setup = state && documentId !== undefined && state.key === keyOf(documentId, page) ? state.setup : null
  const show = (next: GridSetup | null) =>
    setState(next && state && { ...state, setup: next })

  const begin = (target: { documentId: string; page: number }, first: ManualSetup) =>
    setState({ key: keyOf(target.documentId, target.page), ...target, setup: first })

  const start = () => {
    if (!handle || documentId === undefined) return
    begin({ documentId, page }, { phase: 'manual', proposal: DEFAULT_PROPOSAL, notice: null, editingId: null })
  }

  const edit = (grid: PageGrid) => {
    const { box, columns, rows } = grid
    begin({ documentId: grid.documentId, page: grid.page }, { phase: 'manual', proposal: { box, columns, rows }, notice: null, editingId: grid.id })
  }

  const cancel = () => {
    run.current++
    show(null)
  }

  const detectGrid = () => {
    if (!handle || setup?.phase !== 'manual') return
    const back = setup
    const mine = ++run.current
    show({ phase: 'detecting' })
    detect(handle, page).then(
      (found) => {
        if (mine !== run.current) return
        show(found ? { phase: 'proposal', proposal: found, back } : { ...back, notice: NOTHING_FOUND })
      },
      () => {
        if (mine === run.current) show({ ...back, notice: ANALYSIS_FAILED })
      },
    )
  }

  const correct = () => {
    if (setup?.phase === 'proposal') show({ ...setup.back, proposal: setup.proposal, notice: null })
  }

  const dismiss = () => {
    if (setup?.phase === 'proposal') show(setup.back)
  }

  const update = (proposal: GridProposal) => {
    if (setup?.phase === 'manual') show({ ...setup, proposal })
  }

  const setCounts = (columns: number, rows: number) => {
    if (setup?.phase === 'manual') update({ ...setup.proposal, columns: clampCount(columns), rows: clampCount(rows) })
  }

  const save = () => {
    if (!state || (setup?.phase !== 'proposal' && setup?.phase !== 'manual')) return
    const editingId = setup.phase === 'manual' ? setup.editingId : setup.back.editingId
    if (editingId !== null) onUpdate(editingId, setup.proposal)
    else onCreate({ documentId: state.documentId, page: state.page, ...setup.proposal })
    show(null)
  }

  const remove = () => {
    if (setup?.phase !== 'manual' || setup.editingId === null) return
    onRemove(setup.editingId)
    show(null)
  }

  return { setup, start, edit, cancel, detectGrid, correct, dismiss, update, setCounts, save, remove }
}
