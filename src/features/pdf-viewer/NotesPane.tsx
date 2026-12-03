import type { ChangeEvent } from 'react'
import { clampPage, nextNotesSize, type NotesSize, type PatternDocument } from '../../domain/documents'
import type { PdfDocumentHandle } from './pdfEngine'
import { PageView } from './PageView'
import type { PdfStatus } from './usePatternPdf'

interface NotesPaneProps {
  readonly documents: readonly PatternDocument[]
  readonly selected: PatternDocument | undefined
  readonly handle: PdfDocumentHandle | null
  readonly status: PdfStatus
  readonly error: string | null
  readonly page: number
  readonly size: NotesSize
  readonly onSelect: (id: string) => void
  readonly onAdd: (file: File) => void
  readonly onSize: (size: NotesSize) => void
}

/**
 * Conteneur de notes (CLAUDE.md règle 8) : la page du PDF zoomable, sous la grille. Les PDF du projet
 * sont des pastilles (tricot mystère : un PDF de plus chaque semaine) ; ⇕ change la taille.
 */
export function NotesPane({ documents, selected, handle, status, error, page, size, onSelect, onAdd, onSize }: NotesPaneProps) {
  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Vider le champ : le même fichier peut être choisi une seconde fois (après une erreur, par exemple).
    event.target.value = ''
    if (file) onAdd(file)
  }

  return (
    <section className="notes" data-size={size} aria-label="Notes et page du PDF">
      <div className="notes-head">
        <div className="notes-chips" role="group" aria-label="PDF du patron">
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
        <label className="notes-btn">
          <span aria-hidden="true">＋ PDF</span>
          <input type="file" accept="application/pdf,.pdf" className="visually-hidden" aria-label="Ajouter un PDF" onChange={handleFile} />
        </label>
        <button type="button" className="notes-btn" aria-label="Changer la taille des notes" onClick={() => onSize(nextNotesSize(size))}>
          ⇕
        </button>
      </div>
      {error && (
        <p role="alert" className="notes-error">
          {error}
        </p>
      )}
      {size !== 'min' && (
        <div className="notes-body">
          {status === 'loading' && <p role="status" className="notes-empty">Chargement du PDF…</p>}
          {selected === undefined && (
            <p className="notes-empty">Ajoutez le PDF de votre patron pour l'avoir sous les yeux.</p>
          )}
          {handle && selected && (
            <PageView
              key={`${selected.id}:${page}`}
              handle={handle}
              page={clampPage(page, handle.pageCount)}
              label={`Page ${clampPage(page, handle.pageCount)} sur ${handle.pageCount} de ${selected.name}`}
            />
          )}
        </div>
      )}
    </section>
  )
}
