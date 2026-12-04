import { useRef, useState } from 'react'
import { clampCount, createPageGrid, DEFAULT_PROPOSAL, type GridProposal, type PageGrid } from '../../domain/pagegrid'
import type { PdfDocumentHandle } from './pdfEngine'
import { proposeGrid } from './proposeGrid'

const NOTHING_FOUND = 'Aucune grille trouvée : placez le cadre à la main.'
const ANALYSIS_FAILED = 'Impossible d’analyser la page : placez le cadre à la main.'

/** Où en est l'ajout d'une grille : on cherche, on propose (à valider), ou on règle à la main. */
export type GridSetup =
  | { readonly phase: 'detecting' }
  | { readonly phase: 'proposal'; readonly proposal: GridProposal }
  /** `editing` : on règle la grille déjà enregistrée (on peut la retirer). */
  | { readonly phase: 'manual'; readonly proposal: GridProposal; readonly notice: string | null; readonly editing: boolean }

interface Options {
  readonly handle: PdfDocumentHandle | null
  readonly documentId: string | undefined
  /** Page regardée : la grille se rattache à elle. */
  readonly page: number
  /** Grille déjà enregistrée pour le projet. */
  readonly current: PageGrid | undefined
  readonly onSave: (grid: PageGrid | null) => void
  /** La détection ; injectable pour les tests. */
  readonly detect?: typeof proposeGrid | undefined
}

export interface GridSetupApi {
  /** `null` : rien en cours (et toujours `null` après un changement de PDF ou de page). */
  readonly setup: GridSetup | null
  readonly start: () => void
  readonly cancel: () => void
  /** De la proposition au calibrage à la main. */
  readonly correct: () => void
  readonly update: (proposal: GridProposal) => void
  readonly setCounts: (columns: number, rows: number) => void
  readonly save: () => void
  /** Retire la grille enregistrée. */
  readonly remove: () => void
}

/**
 * Ajout ou réglage de la grille d'une page de PDF (ADR-0007) : la détection ne fait que proposer,
 * rien n'est enregistré avant « Utiliser ». L'état est rattaché au PDF et à la page : en changer l'oublie.
 */
export function useGridSetup({ handle, documentId, page, current, onSave, detect = proposeGrid }: Options): GridSetupApi {
  const key = `${documentId ?? ''}:${page}`
  const [state, setState] = useState<{ readonly key: string; readonly setup: GridSetup } | null>(null)
  // Chaque recherche a un numéro : l'abandonner (ou en lancer une autre) rend la réponse en retard sans effet.
  const run = useRef(0)
  const setup = state?.key === key ? state.setup : null
  const show = (next: GridSetup | null) => setState(next && { key, setup: next })

  const start = () => {
    if (!handle || documentId === undefined) return
    if (current?.documentId === documentId && current.page === page) {
      const { box, columns, rows } = current
      return show({ phase: 'manual', proposal: { box, columns, rows }, notice: null, editing: true })
    }
    const mine = ++run.current
    show({ phase: 'detecting' })
    detect(handle, page).then(
      (found) => {
        if (mine !== run.current) return
        show(found ? { phase: 'proposal', proposal: found } : { phase: 'manual', proposal: DEFAULT_PROPOSAL, notice: NOTHING_FOUND, editing: false })
      },
      () => {
        if (mine === run.current) show({ phase: 'manual', proposal: DEFAULT_PROPOSAL, notice: ANALYSIS_FAILED, editing: false })
      },
    )
  }

  const cancel = () => {
    run.current++
    show(null)
  }

  const correct = () => {
    if (setup?.phase === 'proposal') show({ phase: 'manual', proposal: setup.proposal, notice: null, editing: false })
  }

  const update = (proposal: GridProposal) => {
    if (setup?.phase === 'manual') show({ ...setup, proposal })
  }

  const setCounts = (columns: number, rows: number) => {
    if (setup?.phase === 'manual') update({ ...setup.proposal, columns: clampCount(columns), rows: clampCount(rows) })
  }

  const save = () => {
    if (documentId === undefined || (setup?.phase !== 'proposal' && setup?.phase !== 'manual')) return
    onSave(createPageGrid({ documentId, page, ...setup.proposal }))
    show(null)
  }

  const remove = () => {
    onSave(null)
    show(null)
  }

  return { setup, start, cancel, correct, update, setCounts, save, remove }
}
