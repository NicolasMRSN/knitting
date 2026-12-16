import { useCallback, useEffect, useState } from 'react'
import type { MagicMarker, Overrides } from '../../domain/charts'
import { advancedOn, type Counter } from '../../domain/counters'
import { clampPage, type DocumentRepository, type NotesSize } from '../../domain/documents'
import { createPageGrid, MARK_COLORS, nextGridName, type PageGrid } from '../../domain/pagegrid'
import {
  activeGrid,
  addPageGrid,
  clearGridMarks,
  paintGridMarks,
  editWrittenProject,
  followPageGrid,
  linkPageGrids,
  locateSection,
  markerColorsOf,
  markerStyleOf,
  removeDocumentGrids,
  removePageGrid,
  setMarkerStyle,
  setMarkOpacity,
  setPageGridDone,
  setReading,
  showsChart,
  toggleGridMark,
  updatePageGrid,
  updateProject,
  type ProjectRepository,
} from '../../domain/projects'
import { BackupControls } from '../backup/BackupControls'
import { ChartView } from '../chart/ChartView'
import { DEMO_CHART, createDemoProject } from '../chart/demoChart'
import { CounterSheet } from '../counters/CounterSheet'
import { CounterTiles } from '../counters/CounterTiles'
import { dueReminders, reminderKey } from '../counters/describeCounter'
import { NewCounterSheet } from '../counters/NewCounterSheet'
import { ReminderBanner } from '../counters/ReminderBanner'
import { RowActions } from './RowActions'
import { GridPaintPanel } from '../magic/GridPaintPanel'
import { MarkerSheet } from '../markers/MarkerSheet'
import { MagicPanel } from '../magic/MagicPanel'
import { useMagicEditor } from '../magic/useMagicEditor'
import { DocumentsSheet } from '../pdf-viewer/DocumentsSheet'
import { GridChips } from '../pdf-viewer/GridChips'
import { GridZone } from '../pdf-viewer/GridZone'
import { NotesPane } from '../pdf-viewer/NotesPane'
import { PageStrip } from '../pdf-viewer/PageStrip'
import type { PdfEngine } from '../pdf-viewer/pdfEngine'
import { useClips } from '../pdf-viewer/useClips'
import { useDocumentHandle } from '../pdf-viewer/useDocumentHandle'
import { useSimilarCells } from '../magic/useSimilarCells'
import { useGridSetup } from '../pdf-viewer/useGridSetup'
import { useStrokes } from '../pdf-viewer/useStrokes'
import { usePatternPdf } from '../pdf-viewer/usePatternPdf'
import { EditProjectSheet } from '../projects/EditProjectSheet'
import { useProject } from './useProject'

const NO_MARKERS: readonly MagicMarker[] = []
const NO_GRIDS: readonly PageGrid[] = []
const NO_OVERRIDES: Overrides = {}

type SheetState =
  | { readonly kind: 'new' }
  | { readonly kind: 'edit'; readonly id: string }
  | { readonly kind: 'project' }
  | { readonly kind: 'markers' }
  | { readonly kind: 'documents' }
  | null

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
  const [paintGridId, setPaintGridId] = useState<string | undefined>(undefined)
  // On gribouille sur la grille du PDF : le crayon est dans le bandeau des grilles, les outils sous la grille.
  const [drawing, setDrawing] = useState(false)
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

  // Patron écrit : la grille du diagramme repérée sur le PDF ; le suivi y surligne le rang et la colonne.
  const hasChart = project ? showsChart(project) : true
  const pageGrids = project?.pageGrids
  const grids = pageGrids ?? NO_GRIDS
  const followed = project ? activeGrid(project) : undefined
  const settingUp = gridSetup.setup !== null
  const paintOpen = magicOpen && !hasChart && followed !== undefined
  const shownGrid = paintOpen ? (grids.find((candidate) => candidate.id === paintGridId) ?? followed) : followed
  // La fenêtre de la grille garde le PDF de sa grille, quel que soit celui des notes : importer ou choisir un autre PDF ne l'efface pas.
  const zoneDocumentId = !hasChart && shownGrid && !settingUp ? shownGrid.documentId : undefined
  // Chaque fenêtre a ses gribouillis : ceux de la grille (en haut) et ceux de l'aperçu (en bas) ne se mélangent pas.
  // ... et chaque grille les siens : un trait d'avant les grilles (sans grille) va à la première grille de sa page.
  const shownGridId = shownGrid?.id
  const firstGridOnPage = useCallback(
    (page: number) => grids.find((candidate) => candidate.documentId === zoneDocumentId && candidate.page === page)?.id === shownGridId,
    [grids, zoneDocumentId, shownGridId],
  )
  const zoneInk = useStrokes({
    documentId: zoneDocumentId,
    zone: 'zone',
    ...(shownGridId ? { gridId: shownGridId, firstGridOnPage } : {}),
    repository: documentRepository,
    revision: attachmentsRevision,
  })
  // Toujours son propre document, même quand les notes montrent le même : emprunter le leur ferait disparaître puis recharger la
  // grille à chaque changement de PDF dans l'aperçu du bas (retour QA).
  const { handle: zoneHandle, status: zoneStatus } = useDocumentHandle({
    documentId: zoneDocumentId,
    repository: documentRepository,
    engine: pdfEngine,
    revision: attachmentsRevision,
  })
  // 🪄 sur une grille du PDF : la dernière case touchée sert de modèle pour reconnaître les cases semblables (une proposition, jamais enregistrée seule).
  const similar = useSimilarCells({ handle: zoneHandle, grid: paintOpen ? shownGrid : undefined })

  if (!project) {
    return (
      <section aria-label="Suivi du rang" className="tracker">
        <p role="status">Chargement du projet…</p>
      </section>
    )
  }

  const { tracker, rowMode } = project
  const columnHidden = project.columnHidden === true
  // Patron écrit : où l'on en est dans sa section (le rang suivi reste un seul, sur tout le patron).
  const position = hasChart ? undefined : locateSection(project.sections ?? [], tracker.row)
  const where = position ? `rang ${position.rowInSection} sur ${position.section.rows}` : ''
  // Sans `offset` (boutons ▶ ◀, clavier), le trait garde sa place dans la case.
  const setStitch = (stitch: number, offset?: number) => dispatch({ type: 'SET_COLUMN', stitch, ...(offset === undefined ? {} : { offset }) })
  const markerStyle = markerStyleOf(project)
  const markerColors = markerColorsOf(markerStyle, tracker.row)
  // Où regarder pour suivre une grille : son PDF, sa page, pas une capture.
  const showGrid = (grid: PageGrid) => {
    pdf.select(grid.documentId)
    setPages({ ...pages, [grid.documentId]: grid.page })
    setActiveClipId(null)
  }
  const anyMagicOpen = (magicOpen && hasChart) || paintOpen
  const startNewGrid = () => {
    if (notesSize === 'min') setNotesSize('small')
    setActiveClipId(null)
    setDrawing(false)
    gridSetup.start()
  }
  // Un compteur attaché à une grille ne demande rien sur un rang tricoté ailleurs.
  const advanced = (counter: Counter) => advancedOn(counter, tracker)
  const reminders = dueReminders(tracker.counters, tracker.row, dismissed, advanced)
  const editing = sheet?.kind === 'edit' ? tracker.counters.find((counter) => counter.id === sheet.id) : undefined
  const closeSheet = () => setSheet(null)
  // Le stockage d'abord : les grilles d'un PDF ne partent que s'il est bien retiré.
  const removeDocument = async (id: string) => {
    // La capture regardée appartient au PDF affiché : on ne la ferme que si c'est lui qui part.
    const shown = id === pdf.selected?.id
    if (!(await pdf.removeFile(id))) return
    if (shown) setActiveClipId(null)
    change((current, at) => removeDocumentGrids(current, id, at))
  }
  const goToPage = (page: number) => {
    if (pdf.selected) setPages({ ...pages, [pdf.selected.id]: page })
    setActiveClipId(null)
  }
  // La grille suivie est à l'écran (ou en train de s'ouvrir) : « Rang suivant » et les flèches de colonne se rangent juste dessous.
  const underGrid = !anyMagicOpen && !hasChart && followed !== undefined && !settingUp && zoneStatus !== 'error'
  const rowActions = !anyMagicOpen && (
    <RowActions
      canGoBack={tracker.row > 1}
      canGoOn={tracker.totalRows === undefined || tracker.row < tracker.totalRows}
      onPrevious={() => dispatch({ type: 'PREV_ROW' })}
      onNext={() => dispatch({ type: 'NEXT_ROW' })}
      grid={hasChart ? undefined : followed}
      column={underGrid && followed && !columnHidden ? { column: tracker.stitch, columns: followed.columns, onColumn: setStitch } : undefined}
    />
  )
  const reminderBanner = (
    <ReminderBanner
      reminders={anyMagicOpen ? [] : reminders}
      row={tracker.row}
      onAcknowledge={() => setDismissed(new Set([...dismissed, ...reminders.map((reminder) => reminderKey(reminder.id, tracker.row))]))}
    />
  )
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
              setDrawing(false)
              setMagicOpen(!anyMagicOpen)
            }}
          >
            🪄
          </button>
        )}
        {(hasChart || followed) && (
          <button type="button" className="mode-button" aria-label="Marqueurs" onClick={() => setSheet({ kind: 'markers' })}>
            <span aria-hidden="true">🎨 </span>Marqueurs
          </button>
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
      {/* Sur la grille de démonstration sans PDF, les notes proposent déjà d'en ajouter un : pas de rangée de plus. */}
      {!anyMagicOpen && (!hasChart || pdf.documents.length > 0) && (
        <div className="doc-row">
          <button
            type="button"
            className="docs-button"
            // Retirer la grille dont on règle le cadre la ferait disparaître sous le réglage.
            disabled={settingUp}
            aria-label={`${pdf.selected?.name ?? '＋ PDF'} : documents et grilles`}
            onClick={() => setSheet({ kind: 'documents' })}
          >
            📘 {pdf.selected ? `${pdf.selected.name} ▾` : '＋ PDF'}
          </button>
          {pdf.handle && <PageStrip handle={pdf.handle} page={pdfPage} onPage={goToPage} />}
        </div>
      )}
      {hasChart && (
        <ChartView
          chart={DEMO_CHART}
          markers={project.markers}
          overrides={project.overrides}
          showRunCounts={project.showRunCounts}
          row={tracker.row}
          stitch={tracker.stitch}
          mode={rowMode}
          offset={tracker.stitchOffset}
          columnHidden={columnHidden}
          colors={markerColors}
          onSelectColumn={setStitch}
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
          onFollow={(id) => {
            // Chaque grille a ses gribouillis : en changer referme les outils, pour qu'un appui ne trace pas un point.
            setDrawing(false)
            change((current, at) => followPageGrid(current, id, at))
          }}
          onRename={(id, name) => change((current, at) => updatePageGrid(current, id, { name }, at))}
          onEdit={(id) => {
            const grid = grids.find((candidate) => candidate.id === id)
            if (!grid) return
            showGrid(grid)
            setDrawing(false)
            gridSetup.edit(grid)
          }}
          onRemove={(id) => change((current, at) => removePageGrid(current, id, at))}
          onLink={(id, otherId, linked) => change((current, at) => linkPageGrids(current, id, otherId, linked, at))}
          onDone={(id, done) => change((current, at) => setPageGridDone(current, id, done, at))}
          {...(shownGrid ? { pencil: { active: drawing, disabled: settingUp || !zoneHandle, onToggle: () => setDrawing(!drawing) } } : {})}
        />
      )}
      {zoneStatus === 'error' && shownGrid && (
        <p className="grid-elsewhere" role="alert">
          Le PDF de la grille « {shownGrid.name} » n’a pas pu être ouvert.
        </p>
      )}
      {/* La place de la grille est tenue pendant que son PDF s'ouvre : les boutons de rang, dessous, ne sautent pas. */}
      {zoneStatus === 'loading' && shownGrid && (
        <div className="grid-zone" data-testid="grid-zone-loading" aria-hidden="true">
          <div className="grid-zone-view" />
        </div>
      )}
      {zoneHandle && shownGrid && (
        <GridZone
          handle={zoneHandle}
          grid={shownGrid}
          stitch={tracker.stitch}
          offset={tracker.stitchOffset}
          columnHidden={columnHidden}
          rowMode={rowMode}
          colors={markerColors}
          showRuns={project.showRunCounts}
          markOpacity={project.markOpacity}
          onStitch={setStitch}
          ink={zoneInk}
          drawing={drawing}
          onDrawingEnd={() => setDrawing(false)}
          {...(paintOpen
            ? {
                onCell: (cellRow: number, column: number) => {
                  // Pendant une proposition, toucher une case l'ajoute ou la retire de la proposition ; sinon, elle se colore et devient la case modèle.
                  if (similar.state.phase === 'proposal') return similar.toggle(cellRow, column)
                  similar.pick(cellRow, column)
                  change((current, at) => toggleGridMark(current, shownGrid.id, cellRow, column, paintColor, at))
                },
                ...(similar.state.phase === 'proposal' ? { proposal: { cells: similar.state.cells, color: paintColor } } : {}),
              }
            : {})}
        />
      )}
      {underGrid && (
        <>
          {rowActions}
          {reminderBanner}
        </>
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
          fill={!hasChart && (zoneDocumentId === undefined || zoneStatus === 'error')}
          {...(hasChart
            ? {}
            : { grids: { setup: gridSetup } })}
        />
      )}
      {paintOpen && shownGrid && (
        <GridPaintPanel
          grids={grids}
          gridId={shownGrid.id}
          onGrid={setPaintGridId}
          color={paintColor}
          marks={shownGrid.marks}
          showRuns={project.showRunCounts}
          opacity={project.markOpacity?.[paintColor] ?? 100}
          onOpacity={(opacity) => change((current, at) => setMarkOpacity(current, paintColor, opacity, at))}
          onColor={setPaintColor}
          onToggleRuns={(showRunCounts) => patch({ showRunCounts })}
          onClear={(color) => change((current, at) => clearGridMarks(current, shownGrid.id, color, at))}
          similar={{
            picked: similar.picked,
            state: similar.state,
            onFind: similar.find,
            onTolerance: similar.setTolerance,
            onCancel: similar.cancel,
            onApply: () => {
              if (similar.state.phase !== 'proposal') return
              const { cells } = similar.state
              change((current, at) => paintGridMarks(current, shownGrid.id, cells, paintColor, at))
              similar.cancel()
            },
          }}
          onClose={() => {
            similar.cancel()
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
      {!underGrid && (
        <>
          {reminderBanner}
          {rowActions}
        </>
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
            grids={grids}
            advanced={advanced}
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
          others={tracker.counters}
          grids={grids}
          onCreate={(counter) => {
            dispatch({ type: 'ADD_COUNTER', counter })
            closeSheet()
          }}
          onLink={(id, other) => dispatch({ type: 'LINK_COUNTERS', id, other, linked: true })}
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
      {editing && (
        <CounterSheet
          key={editing.id}
          counter={editing}
          others={tracker.counters.filter((counter) => counter.id !== editing.id)}
          grids={grids}
          onEvent={dispatch}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'documents' && (
        <DocumentsSheet
          documents={pdf.documents}
          selectedId={pdf.selected?.id}
          grids={grids}
          error={pdf.error}
          onShow={(id) => {
            pdf.select(id)
            setActiveClipId(null)
          }}
          onAdd={(file) => void pdf.addFile(file)}
          onRemoveDocument={(id) => void removeDocument(id)}
          onRemoveGrid={(id) => change((current, at) => removePageGrid(current, id, at))}
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'markers' && (
        <MarkerSheet
          style={markerStyle}
          mode={rowMode}
          row={tracker.row}
          columnHidden={columnHidden}
          onStyle={(changes) => change((current, at) => setMarkerStyle(current, changes, at))}
          onMode={(mode) => patch({ rowMode: mode })}
          onColumnHidden={(hidden) => patch({ columnHidden: hidden })}
          onClose={closeSheet}
        />
      )}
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
