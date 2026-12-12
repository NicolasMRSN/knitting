import { useRef, useState } from 'react'
import {
  addLine as addGridLine,
  clampCount,
  DEFAULT_PROPOSAL,
  interiorLines,
  moveLine as moveGridLine,
  removeLine as removeGridLine,
  type Axis,
  type GridMarks,
  type GridProposal,
  type PageGrid,
  type PageLines,
} from '../../domain/pagegrid'
import type { PdfDocumentHandle } from './pdfEngine'
import { proposeGrid } from './proposeGrid'

const NOTHING_FOUND = 'Aucune grille trouvée : placez le cadre à la main.'
const FOUND = 'Grille trouvée automatiquement : ajustez les coins au doigt si besoin.'
const ANALYSIS_FAILED = 'Impossible d’analyser la page : placez le cadre à la main.'

const NO_LINES: PageLines = { vertical: [], horizontal: [] }

/** Une ligne qui existe : de 1 à N − 1, ou 0 quand le côté n'a qu'une case. */
const fitLine = (proposal: GridProposal, axis: Axis, line: number): number => {
  const inside = interiorLines(proposal, axis)
  return inside === 0 ? 0 : Math.min(inside, Math.max(1, Math.round(line)))
}

const manualAt = (proposal: GridProposal, rest: Omit<ManualSetup, 'phase' | 'proposal' | 'axis' | 'line'>): ManualSetup => ({
  phase: 'manual',
  proposal,
  ...rest,
  axis: 'column',
  line: fitLine(proposal, 'column', 1),
})

/** Ce que le réglage rend : la forme de la grille (avec ses lignes déplacées) et, pour une grille réglée, ses cases colorées. */
export type GridChange = GridProposal & { readonly marks?: GridMarks }

/**
 * Le réglage : le cadre (à ajuster aux coins), les colonnes et les rangs. `editingId` : on règle une grille déjà
 * enregistrée (sinon, une nouvelle). `lines` : les filets trouvés sur la page, où la ligne qu'on corrige s'aimante.
 */
export interface ManualSetup {
  readonly phase: 'manual'
  readonly proposal: GridProposal
  readonly notice: string | null
  readonly editingId: string | null
  readonly lines: PageLines
  /** Cases colorées de la grille qu'on règle : elles suivent les lignes ajoutées ou retirées. */
  readonly marks?: GridMarks
  /** La ligne qu'on déplace : côté (colonnes ou rangs) et numéro de 1 à N − 1 (dans l'ordre de la page), 0 quand il n'y en a pas. */
  readonly axis: Axis
  readonly line: number
  /** La correction d’une ligne est ouverte : c’est seulement alors qu’elle se voit sur la page. */
  readonly correcting?: boolean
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
  readonly onUpdate: (id: string, change: GridChange) => void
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
  /** Ouvre ou referme la correction d’une ligne (fermée après chaque recherche). */
  readonly setCorrecting: (correcting: boolean) => void
  /** Choisit la ligne à déplacer (côté et numéro) ; hors bornes, on reste dans la grille. */
  readonly selectLine: (axis: Axis, line: number) => void
  /** Pose la ligne choisie au point donné (fraction de la page). */
  readonly moveLine: (value: number) => void
  /** Coupe en deux la case qui suit la ligne choisie ; la nouvelle ligne devient la ligne choisie. */
  readonly addLine: () => void
  /** Retire la ligne choisie : les deux cases qu'elle séparait n'en font plus qu'une. */
  readonly removeLine: () => void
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
    const first = manualAt(DEFAULT_PROPOSAL, { notice: null, editingId: null, lines: NO_LINES })
    begin({ documentId, page }, first)
    search(first)
  }

  const edit = (grid: PageGrid) => {
    const { box, columns, rows, columnCuts, rowCuts, marks } = grid
    const proposal: GridProposal = { box, columns, rows, ...(columnCuts ? { columnCuts } : {}), ...(rowCuts ? { rowCuts } : {}) }
    begin({ documentId: grid.documentId, page: grid.page }, manualAt(proposal, { notice: null, editingId: grid.id, lines: NO_LINES, ...(marks ? { marks } : {}) }))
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
        const kept = { editingId: back.editingId, ...(back.marks ? { marks: back.marks } : {}) }
        show(found.proposal ? manualAt(found.proposal, { ...kept, lines, notice: FOUND }) : { ...back, lines, notice: NOTHING_FOUND })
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

  /** Changer le nombre de colonnes ou de rangs refait les lignes d'équerre ; les cases colorées hors grille sont oubliées à l'enregistrement. */
  const setCounts = (columns: number, rows: number) => {
    if (setup?.phase !== 'manual') return
    const { columnCuts, rowCuts, ...even } = setup.proposal
    void columnCuts
    void rowCuts
    const proposal = { ...even, columns: clampCount(columns), rows: clampCount(rows) }
    show({ ...setup, proposal, line: fitLine(proposal, setup.axis, setup.line) })
  }

  const setCorrecting = (correcting: boolean) => {
    if (setup?.phase === 'manual') show({ ...setup, correcting })
  }

  const selectLine = (axis: Axis, line: number) => {
    if (setup?.phase !== 'manual') return
    show({ ...setup, axis, line: fitLine(setup.proposal, axis, line) })
  }

  /** Applique un changement de lignes à la forme et aux cases colorées qui l'accompagnent, puis choisit la ligne `line`. */
  const reshape = (change: (shape: GridProposal & { marks?: GridMarks }) => GridProposal & { marks?: GridMarks }, line: number) => {
    if (setup?.phase !== 'manual') return
    const { marks, ...proposal } = change({ ...setup.proposal, ...(setup.marks ? { marks: setup.marks } : {}) })
    show({ ...setup, proposal, ...(marks ? { marks } : {}), line: fitLine(proposal, setup.axis, line) })
  }

  const moveLine = (value: number) => {
    if (setup?.phase === 'manual') reshape((shape) => moveGridLine(shape, setup.axis, setup.line, value), setup.line)
  }

  const addLine = () => {
    if (setup?.phase === 'manual') reshape((shape) => addGridLine(shape, setup.axis, setup.line), setup.line + 1)
  }

  const removeLine = () => {
    if (setup?.phase === 'manual') reshape((shape) => removeGridLine(shape, setup.axis, setup.line), setup.line)
  }

  const save = () => {
    if (!state || setup?.phase !== 'manual') return
    if (setup.editingId !== null) onUpdate(setup.editingId, { ...setup.proposal, ...(setup.marks ? { marks: setup.marks } : {}) })
    else onCreate({ documentId: state.documentId, page: state.page, ...setup.proposal })
    show(null)
  }

  const remove = () => {
    if (setup?.phase !== 'manual' || setup.editingId === null) return
    onRemove(setup.editingId)
    show(null)
  }

  return { setup, start, edit, cancel, detectGrid, update, setCounts, setCorrecting, selectLine, moveLine, addLine, removeLine, save, remove }
}
