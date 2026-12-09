import { useRef, useState } from 'react'
import { clampCount, DEFAULT_PROPOSAL, type GridProposal, type PageGrid, type PageLines } from '../../domain/pagegrid'
import type { PdfDocumentHandle } from './pdfEngine'
import { proposeGrid } from './proposeGrid'

const NOTHING_FOUND = 'Aucune grille trouvée : placez le cadre à la main.'
const FOUND = 'Grille trouvée automatiquement : ajustez les coins au doigt si besoin.'
const ANALYSIS_FAILED = 'Impossible d’analyser la page : placez le cadre à la main.'

const NO_LINES: PageLines = { vertical: [], horizontal: [] }

/**
 * Le réglage : le cadre (à ajuster aux coins), les colonnes et les rangs. `editingId` : on règle une grille déjà
 * enregistrée (sinon, une nouvelle). `lines` : les filets trouvés sur la page, où les coins s'aimantent.
 */
export interface ManualSetup {
  readonly phase: 'manual'
  readonly proposal: GridProposal
  readonly notice: string | null
  readonly editingId: string | null
  readonly lines: PageLines
}

/** Où en est l'ajout ou le réglage d'une grille : on règle (la recherche a déjà proposé un cadre), ou on cherche. */
export type GridSetup = ManualSetup | { readonly phase: 'detecting' }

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
  /** Une nouvelle grille sur la page regardée : la recherche part tout de suite et propose un cadre à ajuster. */
  readonly start: () => void
  /** Règle une grille déjà enregistrée ; l'état suit la page de cette grille. */
  readonly edit: (grid: PageGrid) => void
  readonly cancel: () => void
  /** Cherche de nouveau le diagramme sur la page ; le cadre trouvé remplace le réglage. */
  readonly detectGrid: () => void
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
  // Mise à jour fonctionnelle : une réponse de la recherche arrive après coup et ne doit pas écraser un état plus récent.
  const show = (next: GridSetup | null) => setState((previous) => (next && previous ? { ...previous, setup: next } : null))

  const begin = (target: { documentId: string; page: number }, first: ManualSetup) =>
    setState({ key: keyOf(target.documentId, target.page), ...target, setup: first })

  const start = () => {
    if (!handle || documentId === undefined) return
    const first: ManualSetup = { phase: 'manual', proposal: DEFAULT_PROPOSAL, notice: null, editingId: null, lines: NO_LINES }
    begin({ documentId, page }, first)
    search(first)
  }

  const edit = (grid: PageGrid) => {
    const { box, columns, rows } = grid
    begin({ documentId: grid.documentId, page: grid.page }, { phase: 'manual', proposal: { box, columns, rows }, notice: null, editingId: grid.id, lines: NO_LINES })
  }

  const cancel = () => {
    run.current++
    show(null)
  }

  /** Cherche le diagramme : le cadre trouvé remplace celui de `back`, et les filets servent à aimanter les coins. */
  const search = (back: ManualSetup) => {
    if (!handle) return
    const mine = ++run.current
    show({ phase: 'detecting' })
    detect(handle, page).then(
      (found) => {
        if (mine !== run.current) return
        const lines = found.lines
        show(found.proposal ? { ...back, proposal: found.proposal, lines, notice: FOUND } : { ...back, lines, notice: NOTHING_FOUND })
      },
      () => {
        if (mine === run.current) show({ ...back, notice: ANALYSIS_FAILED })
      },
    )
  }

  const detectGrid = () => {
    if (setup?.phase === 'manual') search(setup)
  }

  const update = (proposal: GridProposal) => {
    if (setup?.phase === 'manual') show({ ...setup, proposal })
  }

  const setCounts = (columns: number, rows: number) => {
    if (setup?.phase === 'manual') update({ ...setup.proposal, columns: clampCount(columns), rows: clampCount(rows) })
  }

  const save = () => {
    if (!state || setup?.phase !== 'manual') return
    if (setup.editingId !== null) onUpdate(setup.editingId, setup.proposal)
    else onCreate({ documentId: state.documentId, page: state.page, ...setup.proposal })
    show(null)
  }

  const remove = () => {
    if (setup?.phase !== 'manual' || setup.editingId === null) return
    onRemove(setup.editingId)
    show(null)
  }

  return { setup, start, edit, cancel, detectGrid, update, setCounts, save, remove }
}
