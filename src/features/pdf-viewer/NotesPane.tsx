import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  clampPage,
  lastStroke,
  nextClipName,
  nextNotesSize,
  type InkPoint,
  type NotesSize,
  type PatternDocument,
} from '../../domain/documents'
import { moveCorner, type Corner, type GridProposal } from '../../domain/pagegrid'
import { ClipSheet } from './ClipSheet'
import { GridBar } from './GridBar'
import { GridOverlay } from './GridOverlay'
import { DEFAULT_INK, InkBar, type InkSettings } from './InkBar'
import { NotesMenu } from './NotesMenu'
import { NotesTabList } from './NotesTabs'
import type { PdfDocumentHandle } from './pdfEngine'
import { PageView, type PageViewHandle } from './PageView'
import type { PatternClips } from './useClips'
import type { GridSetup, GridSetupApi } from './useGridSetup'
import type { PatternInk } from './useStrokes'
import type { PdfStatus } from './usePatternPdf'

const NOTHING_TO_CAPTURE = "Rien à capturer pour l'instant : la page n'est pas encore affichée."
/** Identifiant de l'onglet de la page, qui n'est pas une note (aucune capture n'a cet identifiant). */
const PAGE_TAB_ID = '__page__'
/** Durée d'affichage du message qui confirme un PDF ajouté. */
const ADDED_NOTICE_MS = 6000

/** Les PDF connus au dernier rendu, pour reconnaître l'arrivée d'un nouveau (l'ancien reste, le nouveau s'ouvre). */
interface KnownDocuments {
  readonly ids: readonly string[]
  readonly selectedId: string | undefined
}

/**
 * Les grilles de diagrammes du patron écrit, côté pose : l'ajout et le réglage (`setup`, qui vivent plus haut, dans le
 * suivi) se font sur la page entière, la grille en cours seule. Le suivi (rang, colonne) n'est
 * jamais ici : il est dans le conteneur de grille, au-dessus.
 */
export interface NotesGrids {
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
}: NotesPaneProps) {
  const viewRef = useRef<PageViewHandle>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const gridApi = grids?.setup
  const paneRef = useRef<HTMLElement>(null)
  const wasDrawing = useRef(false)
  const [sheet, setSheet] = useState<SheetState>(null)
  const [captureError, setCaptureError] = useState<string | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [inkSettings, setInkSettings] = useState<InkSettings>(DEFAULT_INK)
  const [known, setKnown] = useState<KnownDocuments>({ ids: documents.map((document) => document.id), selectedId: selected?.id })
  const [addedNotice, setAddedNotice] = useState<string | null>(null)
  const activeClip = clips.clips.find((clip) => clip.id === activeClipId)
  const activeChipKey = activeClip?.id ?? ''

  // Un PDF de plus : on le dit, pour que l'ancien (toujours là, avec ses notes) ne passe pas pour effacé.
  const documentIds = documents.map((document) => document.id)
  if (documentIds.join('|') !== known.ids.join('|') || selected?.id !== known.selectedId) {
    setKnown({ ids: documentIds, selectedId: selected?.id })
    const added = documents.filter((document) => !known.ids.includes(document.id))
    const [newDocument] = added
    const previous = documents.find((document) => document.id === known.selectedId) ?? documents.find((document) => document.id !== newDocument?.id)
    const onlyAdded = added.length === 1 && known.ids.length > 0 && known.ids.every((id) => documentIds.includes(id))
    if (onlyAdded && newDocument && previous) {
      setAddedNotice(`« ${newDocument.name} » ajouté. « ${previous.name} » et ses notes sont toujours là.`)
    }
  }
  useEffect(() => {
    if (addedNotice === null) return
    const timer = setTimeout(() => setAddedNotice(null), ADDED_NOTICE_MS)
    return () => clearTimeout(timer)
  }, [addedNotice])

  // Garde l'onglet ouvert visible quand il CHANGE (ou qu'une capture apparaît) : pas à chaque rendu,
  // sinon la rangée reviendrait en arrière pendant qu'on la fait défiler.
  useEffect(() => {
    const active = headRef.current?.querySelector<HTMLElement>('[role="tablist"][aria-label="Notes"] [aria-selected="true"]')
    active?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [activeChipKey, clips.clips.length])
  const selectedPdfId = selected?.id
  useEffect(() => {
    const active = headRef.current?.querySelector<HTMLElement>('[role="tablist"][aria-label="PDF du patron"] [aria-selected="true"]')
    active?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [selectedPdfId])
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
  const gridOverlay = gridUsable ? overlayFor(gridSetup, grids) : undefined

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
      menuButtonRef.current?.focus()
    }
    wasDrawing.current = drawing
  }, [drawing])

  // Chaque étape de l'ajout d'une grille met le focus sur sa barre ; à la fin il revient au bouton qui l'a lancée.
  useEffect(() => {
    if (gridPhase !== undefined) {
      paneRef.current?.querySelector<HTMLElement>('.grid-bar button:not([disabled])')?.focus()
    }
  }, [gridPhase])

  const chooseTab = (id: string) => {
    if (id === PAGE_TAB_ID) return activeClip ? onSelectClip(null) : undefined
    if (size === 'min') onSize('small')
    onSelectClip(id)
  }

  const noteTabs = [
    { id: PAGE_TAB_ID, icon: '📄', label: `Page ${shownPage}`, selected: !activeClip },
    ...clips.clips.map((clip) => ({ id: clip.id, icon: '✂', label: clip.name, selected: clip.id === activeClip?.id })),
  ]
  const pdfTabs = documents.map((document) => ({ id: document.id, icon: '📘', label: document.name, selected: document.id === selected?.id }))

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
      data-pdf-row={documents.length > 1}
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
          <div className="notes-tabs">
            {documents.length > 1 && (
              <div className="notes-tabrow">
                <span className="notes-rowlabel" aria-hidden="true">
                  PDF
                </span>
                <NotesTabList label="PDF du patron" accent="pdf" tabs={pdfTabs} onSelect={onSelect} />
              </div>
            )}
            <div className="notes-tabrow">
              {selected ? (
                <>
                  <span className="notes-rowlabel" aria-hidden="true">
                    Notes
                  </span>
                  <NotesTabList label="Notes" accent="note" tabs={noteTabs} onSelect={chooseTab} />
                </>
              ) : (
                <span className="notes-tabspacer" />
              )}
              <NotesMenu
                buttonRef={menuButtonRef}
                noteName={activeClip?.name}
                canWrite={handle !== null}
                canResize={!fill}
                onNewNote={openCapture}
                onRename={() => activeClip && setSheet({ kind: 'edit', id: activeClip.id })}
                onRemove={() => activeClip && void removeClip(activeClip.id)}
                onAddPdf={() => fileInputRef.current?.click()}
                onDraw={startDrawing}
                onResize={() => onSize(nextNotesSize(size))}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="visually-hidden"
                aria-label="Ajouter un PDF"
                tabIndex={-1}
                onChange={handleFile}
              />
            </div>
          </div>
        )}
      </div>
      {addedNotice !== null && (
        <p role="status" aria-label="PDF ajouté" className="notes-toast">
          {addedNotice}
        </p>
      )}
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
          {selected === undefined && (
            <div className="notes-empty">
              <p>Ajoutez le PDF de votre patron pour l'avoir sous les yeux.</p>
              <button type="button" className="notes-add" onClick={() => fileInputRef.current?.click()}>
                ＋ Ajouter un PDF
              </button>
            </div>
          )}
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
 * Le calque de pose d'une grille, seulement quand on en pose ou règle une : le cadre à ajuster aux coins (avec les filets
 * détectés où il s'aimante). Seule la grille en cours est montrée, pas les autres. Au repos, la page est nue : le suivi
 * est dans le conteneur de grille.
 */
function overlayFor(setup: GridSetup | null, grids: NotesGrids) {
  if (setup === null) return undefined
  return (
    <>
      {setup?.phase === 'manual' && (
        <GridOverlay
          {...setup.proposal}
          mode="manual"
          lines={setup.lines}
          lineAxis={setup.axis}
          line={setup.correcting ? setup.line : 0}
          onLine={grids.setup.moveLine}
          onCorner={(corner: Corner, x: number, y: number) =>
            grids.setup.update({ ...setup.proposal, box: moveCorner(setup.proposal.box, corner, x, y) } satisfies GridProposal)
          }
        />
      )}
    </>
  )
}
