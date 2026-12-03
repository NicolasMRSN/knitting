import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { clampPage, nextClipName, nextNotesSize, type NotesSize, type PatternDocument } from '../../domain/documents'
import { ClipSheet } from './ClipSheet'
import type { PdfDocumentHandle } from './pdfEngine'
import { PageView, type PageViewHandle } from './PageView'
import type { PatternClips } from './useClips'
import type { PdfStatus } from './usePatternPdf'

const NOTHING_TO_CAPTURE = "Rien à capturer pour l'instant : la page n'est pas encore affichée."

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
  /** Capture regardée à la place de la page ; absente de `clips` ou `null` : on regarde la page. */
  readonly activeClipId: string | null
  readonly onSelectClip: (id: string | null) => void
  readonly onSelect: (id: string) => void
  readonly onAdd: (file: File) => void
  readonly onSize: (size: NotesSize) => void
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
  activeClipId,
  onSelectClip,
  onSelect,
  onAdd,
  onSize,
}: NotesPaneProps) {
  const viewRef = useRef<PageViewHandle>(null)
  const [sheet, setSheet] = useState<SheetState>(null)
  const [captureError, setCaptureError] = useState<string | null>(null)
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
  const editing = sheet?.kind === 'edit' ? clips.clips.find((clip) => clip.id === sheet.id) : undefined

  const openCapture = () => {
    setCaptureError(null)
    if (size === 'min') onSize('small')
    setSheet({ kind: 'new' })
  }

  const saveCapture = async (name: string) => {
    setSheet(null)
    const region = viewRef.current?.visibleRegion()
    if (!region) return setCaptureError(NOTHING_TO_CAPTURE)
    const created = await clips.add({ page: activeClip?.page ?? shownPage, region, name })
    if (created) onSelectClip(created.id)
  }

  const removeClip = async (id: string) => {
    setSheet(null)
    await clips.remove(id)
    if (activeClipId === id) onSelectClip(null)
  }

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
    <section className="notes" data-size={size} aria-label="Notes et page du PDF">
      <div className="notes-head">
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
              <button
                type="button"
                className="chip"
                aria-pressed={!activeClip}
                onClick={() => activeClip && onSelectClip(null)}
              >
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
        <label className="notes-btn">
          <span aria-hidden="true">＋ PDF</span>
          <input type="file" accept="application/pdf,.pdf" className="visually-hidden" aria-label="Ajouter un PDF" onChange={handleFile} />
        </label>
        <button type="button" className="notes-btn" aria-label="Capturer la zone affichée" disabled={!handle} onClick={openCapture}>
          ＋ Zone
        </button>
        <button type="button" className="notes-btn" aria-label="Changer la taille des notes" onClick={() => onSize(nextNotesSize(size))}>
          ⇕
        </button>
      </div>
      {(error ?? clips.error ?? captureError) && (
        <p role="alert" className="notes-error">
          {error ?? clips.error ?? captureError}
        </p>
      )}
      {size !== 'min' && (
        <div className="notes-body">
          {status === 'loading' && <p role="status" className="notes-empty">Chargement du PDF…</p>}
          {selected === undefined && (
            <p className="notes-empty">Ajoutez le PDF de votre patron pour l'avoir sous les yeux.</p>
          )}
          {handle && selected && activeClip && (
            <PageView
              key={`${selected.id}:clip:${activeClip.id}`}
              ref={viewRef}
              handle={handle}
              page={clampPage(activeClip.page, handle.pageCount)}
              region={activeClip.region}
              label={`Note : ${activeClip.name}`}
            />
          )}
          {handle && selected && !activeClip && (
            <PageView
              key={`${selected.id}:${page}`}
              ref={viewRef}
              handle={handle}
              page={shownPage}
              label={`Page ${shownPage} sur ${handle.pageCount} de ${selected.name}`}
            />
          )}
        </div>
      )}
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
