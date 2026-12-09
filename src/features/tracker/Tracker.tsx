import { useEffect, useState } from 'react'
import type { MagicMarker, Overrides } from '../../domain/charts'
import { clampPage, type DocumentRepository, type NotesSize } from '../../domain/documents'
import { createPageGrid, MARK_COLORS, nextGridName, type PageGrid } from '../../domain/pagegrid'
import {
  activeGrid,
  addPageGrid,
  clearGridMarks,
  editWrittenProject,
  followPageGrid,
  locateSection,
  removePageGrid,
  setReading,
  showsChart,
  toggleGridMark,
  updatePageGrid,
  updateProject,
  type ProjectRepository,
  type RowMarkerMode,
} from '../../domain/projects'
import { BackupControls } from '../backup/BackupControls'
import { ChartView } from '../chart/ChartView'
import { DEMO_CHART, createDemoProject } from '../chart/demoChart'
import { CounterSheet } from '../counters/CounterSheet'
import { CounterTiles } from '../counters/CounterTiles'
import { dueReminders, reminderKey } from '../counters/describeCounter'
import { NewCounterSheet } from '../counters/NewCounterSheet'
import { ReminderBanner } from '../counters/ReminderBanner'
import { GridPaintPanel } from '../magic/GridPaintPanel'
import { MagicPanel } from '../magic/MagicPanel'
import { useMagicEditor } from '../magic/useMagicEditor'
import { GridChips } from '../pdf-viewer/GridChips'
import { GridZone } from '../pdf-viewer/GridZone'
import { NotesPane } from '../pdf-viewer/NotesPane'
import { PageStrip } from '../pdf-viewer/PageStrip'
import type { PdfEngine } from '../pdf-viewer/pdfEngine'
import { useClips } from '../pdf-viewer/useClips'
import { useGridSetup } from '../pdf-viewer/useGridSetup'
import { useStrokes } from '../pdf-viewer/useStrokes'
import { usePatternPdf } from '../pdf-viewer/usePatternPdf'
import { EditProjectSheet } from '../projects/EditProjectSheet'
import { useProject } from './useProject'

const NEXT_MODE: Record<RowMarkerMode, RowMarkerMode> = { band: 'inverted', inverted: 'off', off: 'band' }
const MODE_LABEL: Record<RowMarkerMode, string> = { band: 'Bande', inverted: 'Inversé', off: 'Aucun' }
const MODE_ICON: Record<RowMarkerMode, string> = { band: '◐', inverted: '◑', off: '○' }

const NO_MARKERS: readonly MagicMarker[] = []
const NO_OVERRIDES: Overrides = {}

type SheetState = { readonly kind: 'new' } | { readonly kind: 'edit'; readonly id: string } | { readonly kind: 'project' } | null

interface TrackerProps {
  readonly repository: ProjectRepository
  readonly documentRepository: DocumentRepository
  readonly pdfEngine: PdfEngine
  /** Projet à ouvrir ; absent ou introuvable : le plus récent. */
  readonly projectId?: string | undefined
  /** Le projet affiché est connu (chargé ou créé), et son nom quand il change : la liste sait lequel est ouvert, le titre de la page aussi. */
  readonly onProjectLoaded?: (id: string, name: string) => void
  readonly onShowProjects?: () => void
}

/** Suivi : rang −/＋, grille zoomable avec marqueur de rang et colonne. Tout est enregistré à chaque tap. */
export function Tracker({ repository, documentRepository, pdfEngine, projectId, onProjectLoaded, onShowProjects }: TrackerProps) {
  const { project, saveError, dispatch, patch, change, replace } = useProject(repository, createDemoProject, undefined, projectId)
  const loadedId = project?.id
  const loadedName = project?.name
  useEffect(() => {
    if (loadedId !== undefined && loadedName !== undefined) onProjectLoaded?.(loadedId, loadedName)
  }, [loadedId, loadedName, onProjectLoaded])
  const [sheet, setSheet] = useState<SheetState>(null)
  // Rappels acquittés : un état d'écran, sans intérêt une fois le rang passé (donc pas enregistré).
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set())
  // Panneau 🪄 : à l'ouverture, un tap sur la grille choisit une case d'exemple au lieu de bouger la colonne.
  const [magicOpen, setMagicOpen] = useState(false)
  // Couleur qui sert à colorer les cases d'une grille du PDF (patron écrit, 🪄).
  const [paintColor, setPaintColor] = useState<string>(MARK_COLORS[0])
  // La grille qu'on colore : n'importe laquelle du patron, pas forcément la suivie (la suivie par défaut).
  // On gribouille sur la page entière du PDF, dans la fenêtre du haut (patron écrit).
  const [drawing, setDrawing] = useState(false)
  const [paintGridId, setPaintGridId] = useState<string | undefined>(undefined)
  const magic = useMagicEditor({
    chart: DEMO_CHART,
    markers: project?.markers ?? NO_MARKERS,
    overrides: project?.overrides ?? NO_OVERRIDES,
    onChange: patch,
  })
  // Incrémenté après l'importation d'une sauvegarde qui a ajouté des PDF ou des captures : on les relit.
  const [attachmentsRevision, setAttachmentsRevision] = useState(0)
  // PDF du patron : la page regardée est retenue par PDF (tricot mystère : on passe de l'un à l'autre).
  const reading = project?.reading
  const pdf = usePatternPdf({
    projectId: project?.id,
    repository: documentRepository,
    engine: pdfEngine,
    revision: attachmentsRevision,
    preferredId: reading?.documentId,
  })
  const [pages, setPages] = useState<Readonly<Record<string, number>>>({})
  const [notesSize, setNotesSize] = useState<NotesSize>('small')
  // Captures de zone du PDF affiché ; la capture regardée remplace la page dans les notes (état d'écran).
  const clips = useClips({ documentId: pdf.selected?.id, repository: documentRepository, revision: attachmentsRevision })
  const ink = useStrokes({ documentId: pdf.selected?.id, repository: documentRepository, revision: attachmentsRevision })
  // Le choix de l'utilisatrice, rattaché au projet ; tant qu'elle n'a rien choisi, on reprend la capture de la dernière fois.
  const [clipChoice, setClipChoice] = useState<{ readonly projectId: string; readonly clipId: string | null } | null>(null)
  const selectedPdfId = pdf.selected?.id
  const resumedClipId = reading && reading.documentId === selectedPdfId ? (reading.clipId ?? null) : null
  const activeClipId = clipChoice && clipChoice.projectId === project?.id ? clipChoice.clipId : resumedClipId
  const setActiveClipId = (clipId: string | null) => {
    if (project) setClipChoice({ projectId: project.id, clipId })
  }
  const resumedPage = reading && reading.documentId === selectedPdfId ? reading.page : 1
  const pdfPage = pdf.selected && pdf.handle ? clampPage(pages[pdf.selected.id] ?? resumedPage, pdf.handle.pageCount) : 1
  // On retient où l'on en est (PDF, page, capture) dès que le PDF du projet est ouvert.
  const rememberable = project !== null && pdf.selected?.projectId === project.id && pdf.handle !== null
  useEffect(() => {
    if (!rememberable || selectedPdfId === undefined) return
    change((current, at) => setReading(current, { documentId: selectedPdfId, page: pdfPage, ...(activeClipId ? { clipId: activeClipId } : {}) }, at))
  }, [rememberable, selectedPdfId, pdfPage, activeClipId, change])
  // Ajout et réglage des grilles repérées sur le PDF (patron écrit) : tenus ici pour savoir quand donner toute la place à la page.
  const gridSetup = useGridSetup({
    handle: pdf.handle,
    documentId: selectedPdfId,
    page: pdfPage,
    onCreate: (found) =>
      change((current, at) =>
        addPageGrid(current, createPageGrid({ id: crypto.randomUUID(), name: nextGridName(current.pageGrids ?? []), ...found }), at),
      ),
    onUpdate: (id, shape) => change((current, at) => updatePageGrid(current, id, shape, at)),
    onRemove: (id) => change((current, at) => removePageGrid(current, id, at)),
  })

  if (!project) {
    return (
      <section aria-label="Suivi du rang" className="tracker">
        <p role="status">Chargement du projet…</p>
      </section>
    )
  }

  const { tracker, rowMode } = project
  const hasChart = showsChart(project)
  // Patron écrit : où l'on en est dans sa section (le rang suivi reste un seul, sur tout le patron).
  const position = hasChart ? undefined : locateSection(project.sections ?? [], tracker.row)
  const where = position ? `rang ${position.rowInSection} sur ${position.section.rows}` : ''
  // Patron écrit : la grille du diagramme repérée sur le PDF ; le suivi y surligne le rang et la colonne.
  const grids = project.pageGrids ?? []
  const followed = activeGrid(project)
  const setStitch = (stitch: number) => dispatch({ type: 'SET_COLUMN', stitch })
  // Où regarder pour suivre une grille : son PDF, sa page, pas une capture.
  const showGrid = (grid: PageGrid) => {
    pdf.select(grid.documentId)
    setPages({ ...pages, [grid.documentId]: grid.page })
    setActiveClipId(null)
  }
  const settingUp = gridSetup.setup !== null
  // Le conteneur de la grille suivie : seulement quand son PDF est celui qu'on regarde, et pas pendant l'ajout d'une grille.
  const paintOpen = magicOpen && !hasChart && followed !== undefined
  const shownGrid = paintOpen ? (grids.find((candidate) => candidate.id === paintGridId) ?? followed) : followed
  const zoneHandle = shownGrid && pdf.handle && selectedPdfId === shownGrid.documentId && !settingUp && !drawing ? pdf.handle : null
  const anyMagicOpen = (magicOpen && hasChart) || paintOpen
  const startNewGrid = () => {
    if (notesSize === 'min') setNotesSize('small')
    setActiveClipId(null)
    setDrawing(false)
    gridSetup.start()
  }
  const startDrawing = () => {
    gridSetup.cancel()
    setActiveClipId(null)
    setDrawing(true)
  }
  const reminders = dueReminders(tracker.counters, tracker.row, dismissed)
  const editing = sheet?.kind === 'edit' ? tracker.counters.find((counter) => counter.id === sheet.id) : undefined
  const closeSheet = () => setSheet(null)
  const goToPage = (page: number) => {
    if (pdf.selected) setPages({ ...pages, [pdf.selected.id]: page })
    setActiveClipId(null)
  }
  return (
    <section aria-label="Suivi du rang" className="tracker">
      <header className="tracker-head">
        <h1>
          Rang {tracker.row}
          {tracker.totalRows !== undefined && <small> / {tracker.totalRows}</small>}
        </h1>
        {/* Région vivante toujours présente : le changement de texte est annoncé, pas l'insertion. */}
        <p role="status" aria-label="Position dans le patron" className="visually-hidden">
          {tracker.totalRows === undefined ? `Rang ${tracker.row}` : `Rang ${tracker.row} sur ${tracker.totalRows}`}
          {position && `, ${position.section.name}, ${where}`}
        </p>
        {(hasChart || followed) && (
          <button
            type="button"
            className="mode-button"
            aria-pressed={anyMagicOpen}
            aria-label="Marqueurs magiques"
            onClick={() => {
              setPaintGridId(undefined)
              setMagicOpen(!anyMagicOpen)
            }}
          >
            🪄
          </button>
        )}
        {hasChart && (
          <>
            <button
              type="button"
              className="mode-button"
              aria-label={`Marqueur de rang : ${MODE_LABEL[rowMode].toLowerCase()}. Changer de mode`}
              onClick={() => patch({ rowMode: NEXT_MODE[rowMode] })}
            >
              {MODE_ICON[rowMode]} {MODE_LABEL[rowMode]}
            </button>
          </>
        )}
        <button type="button" className="mode-button" aria-label="Modifier le projet" onClick={() => setSheet({ kind: 'project' })}>
          ✎
        </button>
        {onShowProjects && (
          <button type="button" className="mode-button" aria-label="Mes projets" onClick={onShowProjects}>
            ☰
          </button>
        )}
      </header>
      {position && (
        <p className="section-line">
          <b>{position.section.name}</b> <small>{where}</small>
        </p>
      )}
      {saveError && (
        <p role="alert" className="save-error">
          {saveError}
        </p>
      )}
      {!anyMagicOpen && pdf.handle && <PageStrip handle={pdf.handle} page={pdfPage} onPage={goToPage} />}
      {hasChart && (
        <ChartView
          chart={DEMO_CHART}
          markers={project.markers}
          overrides={project.overrides}
          showRunCounts={project.showRunCounts}
          row={tracker.row}
          stitch={tracker.stitch}
          mode={rowMode}
          onSelectColumn={(stitch) => dispatch({ type: 'SET_COLUMN', stitch })}
          onTapCell={magicOpen ? magic.tapCell : undefined}
          sample={magicOpen && magic.session.sample ? { row: magic.session.sample.row, stitch: magic.session.sample.col } : null}
        />
      )}
      {!hasChart && !anyMagicOpen && (grids.length > 0 || settingUp || pdf.documents.length > 0) && (
        <GridChips
          grids={grids}
          activeId={project.activeGridId}
          adding={settingUp}
          canAdd={pdf.handle !== null}
          onAdd={startNewGrid}
          drawing={drawing}
          onDraw={startDrawing}
          onFollow={(id) => {
            const grid = grids.find((candidate) => candidate.id === id)
            if (grid) showGrid(grid)
            change((current, at) => followPageGrid(current, id, at))
          }}
          onRename={(id, name) => change((current, at) => updatePageGrid(current, id, { name }, at))}
          onEdit={(id) => {
            const grid = grids.find((candidate) => candidate.id === id)
            if (!grid) return
            showGrid(grid)
            gridSetup.edit(grid)
          }}
          onRemove={(id) => change((current, at) => removePageGrid(current, id, at))}
        />
      )}
      {!hasChart && followed && !settingUp && !zoneHandle && (
        <p className="grid-elsewhere">
          La grille suivie « {followed.name} » est dans un autre PDF.{' '}
          <button type="button" onClick={() => showGrid(followed)}>
            L’afficher
          </button>
        </p>
      )}
      {zoneHandle && shownGrid && (
        <GridZone
          handle={zoneHandle}
          grid={shownGrid}
          row={tracker.row}
          stitch={tracker.stitch}
          showRuns={project.showRunCounts}
          onStitch={setStitch}
          strokes={ink.strokes}
          {...(paintOpen ? { onCell: (cellRow: number, column: number) => change((current, at) => toggleGridMark(current, shownGrid.id, cellRow, column, paintColor, at)) } : {})}
        />
      )}
      {!anyMagicOpen && (
        <NotesPane
          documents={pdf.documents}
          selected={pdf.selected}
          handle={pdf.handle}
          status={pdf.status}
          error={pdf.error}
          page={pdfPage}
          size={notesSize}
          clips={clips}
          ink={ink}
          activeClipId={activeClipId}
          onSelectClip={setActiveClipId}
          onSelect={pdf.select}
          onAdd={(file) => void pdf.addFile(file)}
          onSize={setNotesSize}
          fill={!hasChart && !zoneHandle}
          {...(hasChart
            ? {}
            : { grids: { all: grids, setup: gridSetup }, drawing, onDrawingChange: setDrawing })}
        />
      )}
      {paintOpen && shownGrid && (
        <GridPaintPanel
          grids={grids}
          gridId={shownGrid.id}
          onGrid={(id) => {
            const grid = grids.find((candidate) => candidate.id === id)
            if (grid) showGrid(grid)
            setPaintGridId(id)
          }}
          color={paintColor}
          marks={shownGrid.marks}
          showRuns={project.showRunCounts}
          onColor={setPaintColor}
          onToggleRuns={(showRunCounts) => patch({ showRunCounts })}
          onClear={(color) => change((current, at) => clearGridMarks(current, shownGrid.id, color, at))}
          onClose={() => {
            setPaintGridId(undefined)
            setMagicOpen(false)
          }}
        />
      )}
      {magicOpen && hasChart && (
        <MagicPanel
          chart={DEMO_CHART}
          markers={project.markers}
          overrides={project.overrides}
          showRunCounts={project.showRunCounts}
          editor={magic}
          onToggleNumbers={(showRunCounts) => patch({ showRunCounts })}
          onClose={() => setMagicOpen(false)}
        />
      )}
      <ReminderBanner
        reminders={anyMagicOpen ? [] : reminders}
        row={tracker.row}
        onAcknowledge={() => setDismissed(new Set([...dismissed, ...reminders.map((reminder) => reminderKey(reminder.id, tracker.row))]))}
      />
      {!anyMagicOpen && (
        <div className="actions">
          <button type="button" aria-label="Rang précédent" onClick={() => dispatch({ type: 'PREV_ROW' })} disabled={tracker.row <= 1}>
            −
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => dispatch({ type: 'NEXT_ROW' })}
            disabled={tracker.totalRows !== undefined && tracker.row >= tracker.totalRows}
          >
            Rang suivant ＋
          </button>
        </div>
      )}
      {!anyMagicOpen && (
        <section className="counters" aria-label="Compteurs">
          <div className="counters-head">
            <h2>Compteurs</h2>
            <button type="button" className="add-counter" onClick={() => setSheet({ kind: 'new' })}>
              ＋ Compteur
            </button>
          </div>
          <CounterTiles
            counters={tracker.counters}
            row={tracker.row}
            dismissed={dismissed}
            onEvent={dispatch}
            onOpen={(counter) => setSheet({ kind: 'edit', id: counter.id })}
          />
        </section>
      )}
      {sheet?.kind === 'new' && (
        <NewCounterSheet
          currentRow={tracker.row}
          onCreate={(counter) => {
            dispatch({ type: 'ADD_COUNTER', counter })
            closeSheet()
          }}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'project' && (
        <EditProjectSheet
          project={project}
          onSave={({ name, sections }) =>
            change((current, at) => (sections ? editWrittenProject(current, { name, sections }, at) : updateProject(current, { name }, at)))
          }
          onClose={closeSheet}
        />
      )}
      {editing && <CounterSheet key={editing.id} counter={editing} onEvent={dispatch} onClose={closeSheet} />}
      {!anyMagicOpen && (
        <BackupControls
          repository={repository}
          documentRepository={documentRepository}
          project={project}
          onImported={replace}
          onAddPdf={(file) => void pdf.addFile(file)}
          onAttachmentsImported={() => setAttachmentsRevision((revision) => revision + 1)}
        />
      )}
    </section>
  )
}
