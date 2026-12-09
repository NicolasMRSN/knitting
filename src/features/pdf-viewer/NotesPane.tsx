import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  clampPage,
  lastStroke,
  nextClipName,
  nextNotesSize,
  INK_COLORS,
  type InkPoint,
  type NotesSize,
  type PatternDocument,
} from '../../domain/documents'
import { moveCorner, type Corner, type GridProposal, type PageGrid } from '../../domain/pagegrid'
import { ClipSheet } from './ClipSheet'
import { GridBar } from './GridBar'
import { GridOverlay } from './GridOverlay'
import { InkBar, type InkSettings } from './InkBar'
import type { PdfDocumentHandle } from './pdfEngine'
import { PageView, type PageViewHandle } from './PageView'
import type { PatternClips } from './useClips'
import type { GridSetup, GridSetupApi } from './useGridSetup'
import type { PatternInk } from './useStrokes'
import type { PdfStatus } from './usePatternPdf'

/** Stylo rouge moyen : visible sur un patron imprimé, et rien à régler pour un simple trait. */
const DEFAULT_INK: InkSettings = {
  tool: 'pen',
  size: 'medium',
  color: INK_COLORS[1],
}

const NOTHING_TO_CAPTURE = "Rien à capturer pour l'instant : la page n'est pas encore affichée."

/**
 * Les grilles de diagrammes du patron écrit, côté pose : l'ajout et le réglage (`setup`, qui vivent plus haut, dans le
 * suivi) se font sur la page entière, avec les autres grilles de la page en pointillés. Le suivi (rang, colonne) n'est
 * jamais ici : il est dans le conteneur de grille, au-dessus.
 */
export interface NotesGrids {
  readonly all: readonly PageGrid[]
  readonly setup: GridSetupApi
}

type SheetState = { readonly kind: 'new' } | { readonly kind: 'edit'; readonly id: string } | null

interface NotesPaneProps {
  readonly documents: readonly PatternDocument[]
  readonly selected: PatternDocument | undefined
  readonly handle: PdfDocumentHandle | null
  readonly status: PdfStatus
  readonly error: string | null
  readonly page: number
  readonly size: NotesSize
  /** Captures de zone du PDF affiché, avec de quoi les créer, renommer et supprimer. */
  readonly clips: PatternClips
  /** Gribouillis du PDF affiché, avec de quoi les tracer, les gommer et les annuler. */
  readonly ink: PatternInk
  /** Capture regardée à la place de la page ; absente de `clips` ou `null` : on regarde la page. */
  readonly activeClipId: string | null
  readonly onSelectClip: (id: string | null) => void
  readonly onSelect: (id: string) => void
  readonly onAdd: (file: File) => void
  readonly onSize: (size: NotesSize) => void
  /** Prend toute la place libre (patron écrit : pas de grille) ; la taille ne se règle plus. */
  readonly fill?: boolean
  /** Présent pour un patron écrit : la page sert à poser les grilles (le suivi lance l'ajout) ; absent : pas de grille du PDF. */
  readonly grids?: NotesGrids
  /** Le dessin est piloté de l'extérieur (patron écrit : « ✏️ Dessiner » est dans la rangée des grilles, en haut) ; absent : le bouton ✏️ des notes. */
  readonly drawing?: boolean
  readonly onDrawingChange?: (drawing: boolean) => void
}

/**
 * Conteneur de notes (CLAUDE.md règle 8) : la page du PDF zoomable, sous la grille, ou une capture de
 * zone à sa place. Les PDF du projet sont des pastilles (tricot mystère : un PDF de plus chaque
 * semaine), puis la page et les captures ; ＋ Zone enregistre la zone affichée ; ⇕ change la taille.
 */
export function NotesPane({
  documents,
  selected,
  handle,
  status,
  error,
  page,
  size,
  clips,
  ink,
  activeClipId,
  onSelectClip,
  onSelect,
  onAdd,
  onSize,
  fill = false,
  grids,
  drawing: drawingProp,
  onDrawingChange,
}: NotesPaneProps) {
  const viewRef = useRef<PageViewHandle>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const drawButtonRef = useRef<HTMLButtonElement>(null)
  const gridApi = grids?.setup
  const paneRef = useRef<HTMLElement>(null)
  const wasDrawing = useRef(false)
  const [sheet, setSheet] = useState<SheetState>(null)
  const [captureError, setCaptureError] = useState<string | null>(null)
  const [innerDrawing, setInnerDrawing] = useState(false)
  const drawing = drawingProp ?? innerDrawing
  const setDrawing = (next: boolean) => {
    setInnerDrawing(next)
    onDrawingChange?.(next)
  }
  const [inkSettings, setInkSettings] = useState<InkSettings>(DEFAULT_INK)
  const activeClip = clips.clips.find((clip) => clip.id === activeClipId)
  const chipsRef = useRef<HTMLDivElement>(null)
  const activeChipKey = activeClip?.id ?? ''
  // Garde la pastille active visible quand elle CHANGE (ou qu'une capture apparaît) : pas à chaque rendu,
  // sinon la barre reviendrait en arrière pendant qu'on la fait défiler.
  useEffect(() => {
    const active = chipsRef.current?.querySelector<HTMLElement>('.notes-chips-group[aria-label="Notes"] [aria-pressed="true"]')
    active?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [activeChipKey, clips.clips.length])
  const shownPage = handle ? clampPage(page, handle.pageCount) : page
  // Page sur laquelle on dessine : celle de la capture regardée, sinon la page affichée.
  const inkPage = activeClip ? clampPage(activeClip.page, handle?.pageCount ?? activeClip.page) : shownPage
  const onInkPage = ink.strokes.some((stroke) => stroke.page === inkPage)
  // Avec la main, on ne dessine pas : un doigt déplace la page (le dessin n'est pas le seul moyen de la bouger).
  const { tool } = inkSettings
  const inkSettingsInUse = drawing && tool !== 'hand' ? { ...inkSettings, tool } : null
  const strokeCount = ink.strokes.filter((stroke) => stroke.page === inkPage).length
  // Annoncé aux lecteurs d'écran à chaque trait ajouté, annulé ou effacé : le dessin lui-même est muet.
  const inkAnnouncement = drawing ? `Dessin : ${strokeCount} ${strokeCount > 1 ? 'traits' : 'trait'} sur cette page` : ''
  const editing = sheet?.kind === 'edit' ? clips.clips.find((clip) => clip.id === sheet.id) : undefined

  // Les grilles se posent sur la page entière, pas sur une capture de zone ; le dessin les montre en pointillés.
  const gridUsable = grids !== undefined && !activeClip
  const gridSetup = gridUsable ? grids.setup.setup : null
  const gridPhase = gridSetup?.phase
  const gridOverlay = gridUsable ? overlayFor(gridSetup, grids, selected?.id, shownPage, drawing) : undefined

  const openCapture = () => {
    setCaptureError(null)
    if (size === 'min') onSize('small')
    setSheet({ kind: 'new' })
  }

  const saveCapture = async (name: string) => {
    setSheet(null)
    const region = viewRef.current?.visibleRegion()
    if (!region) return setCaptureError(NOTHING_TO_CAPTURE)
    const created = await clips.add({
      page: activeClip?.page ?? shownPage,
      region,
      name,
    })
    if (created) onSelectClip(created.id)
  }

  const removeClip = async (id: string) => {
    setSheet(null)
    await clips.remove(id)
    if (activeClipId === id) onSelectClip(null)
  }

  const startDrawing = () => {
    gridApi?.cancel()
    setCaptureError(null)
    setSheet(null)
    if (size !== 'large' && !fill) onSize('large')
    setDrawing(true)
  }

  const addStroke = (points: readonly InkPoint[]) => {
    if (inkSettings.tool === 'eraser' || inkSettings.tool === 'hand') return
    void ink.add({
      page: inkPage,
      kind: inkSettings.tool,
      size: inkSettings.size,
      color: inkSettings.color,
      points,
    })
  }

  // Les pastilles ou le crayon qui avaient le focus disparaissent en changeant de mode : on le déplace au lieu de le perdre.
  useEffect(() => {
    if (drawing) {
      headRef.current?.querySelector<HTMLElement>('.ink-bar [aria-pressed="true"]')?.focus()
    } else if (wasDrawing.current) {
      drawButtonRef.current?.focus()
    }
    wasDrawing.current = drawing
  }, [drawing])

  // Chaque étape de l'ajout d'une grille met le focus sur sa barre ; à la fin il revient au bouton qui l'a lancée.
  useEffect(() => {
    if (gridPhase !== undefined) {
      paneRef.current?.querySelector<HTMLElement>('.grid-bar button:not([disabled])')?.focus()
    }
  }, [gridPhase])

  const chooseClip = (id: string) => {
    if (id === activeClip?.id) return setSheet({ kind: 'edit', id })
    if (size === 'min') onSize('small')
    onSelectClip(id)
  }

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Vider le champ : le même fichier peut être choisi une seconde fois (après une erreur, par exemple).
    event.target.value = ''
    if (file) onAdd(file)
  }

  return (
    <section
      ref={paneRef}
      className="notes"
      data-size={size}
      data-fill={fill}
      aria-label="Notes et page du PDF"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        if (drawing) setDrawing(false)
        else if (gridPhase !== undefined) gridApi?.cancel()
      }}
    >
      <p className="visually-hidden" aria-live="polite">
        {inkAnnouncement}
      </p>
      <div className="notes-head" ref={headRef}>
        {drawing ? (
          <InkBar
            key={inkPage}
            settings={inkSettings}
            canUndo={lastStroke(ink.strokes, inkPage) !== undefined}
            canClear={onInkPage}
            onChange={setInkSettings}
            onUndo={() => void ink.undo(inkPage)}
            onClear={() => void ink.clearPage(inkPage)}
            onDone={() => setDrawing(false)}
          />
        ) : (
          <div className="notes-chips" ref={chipsRef}>
            {documents.length > 1 && (
              <div className="notes-chips-group" role="group" aria-label="PDF du patron">
                {documents.map((document) => (
                  <button
                    key={document.id}
                    type="button"
                    className="chip"
                    aria-pressed={document.id === selected?.id}
                    onClick={() => onSelect(document.id)}
                  >
                    {document.name}
                  </button>
                ))}
              </div>
            )}
            {selected && (
              <div className="notes-chips-group" role="group" aria-label="Notes">
                <button type="button" className="chip" aria-pressed={!activeClip} onClick={() => activeClip && onSelectClip(null)}>
                  📄 Page {shownPage}
                </button>
                {clips.clips.map((clip) => (
                  <button
                    key={clip.id}
                    type="button"
                    className="chip"
                    aria-pressed={clip.id === activeClip?.id}
                    onClick={() => chooseClip(clip.id)}
                  >
                    {clip.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!drawing && (
          <>
            <label className="notes-btn">
              <span aria-hidden="true">＋ PDF</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="visually-hidden"
                aria-label="Ajouter un PDF"
                onChange={handleFile}
              />
            </label>
            {!grids && (
              <button
                type="button"
                className="notes-btn"
                aria-label="Dessiner sur la page"
                ref={drawButtonRef}
                disabled={!handle || drawing}
                onClick={startDrawing}
              >
                ✏️
              </button>
            )}
            <button type="button" className="notes-btn" aria-label="Capturer la zone affichée" disabled={!handle} onClick={openCapture}>
              ＋ Zone
            </button>
            {!fill && (
              <button
                type="button"
                className="notes-btn"
                aria-label="Changer la taille des notes"
                onClick={() => onSize(nextNotesSize(size))}
              >
                ⇕
              </button>
            )}
          </>
        )}
      </div>
      {(error ?? clips.error ?? ink.error ?? captureError) && (
        <p role="alert" className="notes-error">
          {error ?? clips.error ?? ink.error ?? captureError}
        </p>
      )}
      {size !== 'min' && (
        <div className="notes-body">
          {status === 'loading' && (
            <p role="status" className="notes-empty">
              Chargement du PDF…
            </p>
          )}
          {selected === undefined && <p className="notes-empty">Ajoutez le PDF de votre patron pour l'avoir sous les yeux.</p>}
          {handle && selected && activeClip && (
            <PageView
              key={`${selected.id}:clip:${activeClip.id}`}
              ref={viewRef}
              handle={handle}
              page={clampPage(activeClip.page, handle.pageCount)}
              region={activeClip.region}
              label={`Note : ${activeClip.name}`}
              strokes={ink.strokes}
              ink={inkSettingsInUse}
              onStroke={addStroke}
              onErase={(id) => void ink.remove(id)}
            />
          )}
          {handle && selected && !activeClip && (
            <PageView
              key={`${selected.id}:${page}`}
              ref={viewRef}
              handle={handle}
              page={shownPage}
              label={`Page ${shownPage} sur ${handle.pageCount} de ${selected.name}`}
              strokes={ink.strokes}
              ink={inkSettingsInUse}
              onStroke={addStroke}
              onErase={(id) => void ink.remove(id)}
              overlay={gridOverlay}
            />
          )}
        </div>
      )}
      {size !== 'min' && gridUsable && gridSetup !== null && <GridBar setup={gridSetup} api={grids.setup} tracking={null} />}
      {sheet?.kind === 'new' && (
        <ClipSheet suggestedName={nextClipName(clips.clips)} onSave={(name) => void saveCapture(name)} onClose={() => setSheet(null)} />
      )}
      {editing && (
        <ClipSheet
          clip={editing}
          suggestedName={editing.name}
          onSave={(name) => {
            void clips.rename(editing.id, name)
            setSheet(null)
          }}
          onRemove={() => void removeClip(editing.id)}
          onClose={() => setSheet(null)}
        />
      )}
    </section>
  )
}

/**
 * Les calques des grilles de la page, seulement quand on pose une grille ou qu'on dessine : les autres grilles de la page en
 * pointillés avec leur nom, et, pendant le réglage, le cadre à ajuster aux coins (avec les filets détectés où il s'aimante).
 * Au repos, la page est nue : le suivi est dans le conteneur de grille.
 */
function overlayFor(setup: GridSetup | null, grids: NotesGrids, documentId: string | undefined, page: number, drawing: boolean) {
  if (setup === null && !drawing) return undefined
  const editingId = setup?.phase === 'manual' ? setup.editingId : null
  const others = grids.all.filter((grid) => grid.documentId === documentId && grid.page === page && grid.id !== editingId)
  return (
    <>
      {others.map((grid) => (
        <GridOverlay key={grid.id} box={grid.box} columns={grid.columns} rows={grid.rows} mode="other" label={grid.name} />
      ))}
      {setup?.phase === 'manual' && (
        <GridOverlay
          {...setup.proposal}
          mode="manual"
          lines={setup.lines}
          onCorner={(corner: Corner, x: number, y: number) =>
            grids.setup.update({ ...setup.proposal, box: moveCorner(setup.proposal.box, corner, x, y) } satisfies GridProposal)
          }
        />
      )}
    </>
  )
}
