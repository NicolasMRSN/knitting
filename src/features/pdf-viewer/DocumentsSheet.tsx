import { useRef, useState, type ChangeEvent } from 'react'
import type { PatternDocument } from '../../domain/documents'
import type { PageGrid } from '../../domain/pagegrid'
import { Sheet } from '../../ui/Sheet'

interface DocumentsSheetProps {
  readonly documents: readonly PatternDocument[]
  readonly selectedId: string | undefined
  readonly grids: readonly PageGrid[]
  readonly error: string | null
  readonly onShow: (id: string) => void
  readonly onAdd: (file: File) => void
  readonly onRemoveDocument: (id: string) => void
  readonly onRemoveGrid: (id: string) => void
  readonly onClose: () => void
}

/** « Retirer » puis « Sûr ? » : rien ne part sur un seul appui. */
function RemoveButton({ name, onRemove }: { name: string; onRemove: () => void }) {
  const [armed, setArmed] = useState(false)
  return (
    <button
      type="button"
      className={armed ? 'danger armed' : 'danger'}
      aria-label={armed ? `Sûr ? Retirer ${name}` : `Retirer ${name}`}
      onClick={() => (armed ? onRemove() : setArmed(true))}
    >
      {armed ? 'Sûr ?' : 'Retirer'}
    </button>
  )
}

/** Les PDF et les grilles du patron, à portée depuis le haut de l'écran : afficher, ajouter, retirer. */
export function DocumentsSheet({ documents, selectedId, grids, error, onShow, onAdd, onRemoveDocument, onRemoveGrid, onClose }: DocumentsSheetProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Le même fichier doit pouvoir être choisi deux fois de suite (après un retrait).
    event.target.value = ''
    if (file) onAdd(file)
  }

  return (
    <Sheet title="📘 Documents et grilles" onClose={onClose}>
      <h3 className="sheet-label">PDF du patron</h3>
      {documents.map((document) => {
        const shown = document.id === selectedId
        return (
          <div key={document.id} className="sheet-line">
            <span>
              {document.name} · {document.pageCount} p.
            </span>
            <button type="button" aria-label={shown ? `Affiché : ${document.name}` : `Afficher ${document.name}`} disabled={shown} onClick={() => onShow(document.id)}>
              {shown ? 'Affiché' : 'Afficher'}
            </button>
            <RemoveButton name={document.name} onRemove={() => onRemoveDocument(document.id)} />
          </div>
        )
      })}
      <p className="sheet-info">Retirer un PDF retire aussi ses grilles, ses notes et ses gribouillis. Le fichier d’origine reste sur le téléphone.</p>
      {error && (
        <p role="alert" className="sheet-error">
          {error}
        </p>
      )}
      <div className="sheet-actions">
        <button type="button" className="primary" onClick={() => fileRef.current?.click()}>
          ＋ Ajouter un PDF
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,.pdf"
        className="visually-hidden"
        aria-label="Fichier PDF à ajouter"
        tabIndex={-1}
        onChange={handleFile}
      />
      {grids.length > 0 && <h3 className="sheet-label">Grilles</h3>}
      {grids.map((grid) => (
        <div key={grid.id} className="sheet-line">
          <span>
            {grid.name} · {grid.rows} rangs
          </span>
          <RemoveButton name={grid.name} onRemove={() => onRemoveGrid(grid.id)} />
        </div>
      ))}
    </Sheet>
  )
}
