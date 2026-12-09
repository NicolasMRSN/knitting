import { useState, type FormEvent } from 'react'
import type { PageGrid } from '../../domain/pagegrid'
import { Sheet } from '../../ui/Sheet'

const MAX_GRID_NAME = 30

interface GridChipsProps {
  readonly grids: readonly PageGrid[]
  /** La grille suivie ; une seule à la fois. */
  readonly activeId: string | undefined
  /** Une nouvelle grille est en cours de pose : elle prend la place de « ＋ Grille », les autres se mettent de côté. */
  readonly adding: boolean
  /** Il faut un PDF ouvert pour poser une grille. */
  readonly canAdd: boolean
  readonly onAdd: () => void
  /** On dessine sur la page entière du PDF (la fenêtre du haut). */
  readonly drawing: boolean
  readonly onDraw: () => void
  readonly onFollow: (id: string) => void
  readonly onRename: (id: string, name: string) => void
  readonly onEdit: (id: string) => void
  readonly onRemove: (id: string) => void
}

interface GridSheetProps {
  readonly grid: PageGrid
  readonly followed: boolean
  readonly onFollow: () => void
  readonly onRename: (name: string) => void
  readonly onEdit: () => void
  readonly onRemove: () => void
  readonly onClose: () => void
}

/** Fiche d'une grille : la suivre (une seule à la fois), la renommer, régler son cadre, la retirer en deux appuis. */
function GridSheet({ grid, followed, onFollow, onRename, onEdit, onRemove, onClose }: GridSheetProps) {
  const [name, setName] = useState(grid.name)
  const [armed, setArmed] = useState(false)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (name.trim() !== '' && name.trim() !== grid.name) onRename(name)
    onClose()
  }

  return (
    <Sheet title={`Grille : ${grid.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="sheet-form">
        <label>
          Nom
          <input type="text" value={name} maxLength={MAX_GRID_NAME} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </label>
        <p className="sheet-info">
          {followed
            ? 'Cette grille est suivie : son rang et sa colonne sont marqués.'
            : 'Une seule grille est suivie à la fois. En la suivant, son rang 1 devient le rang en cours.'}
        </p>
        <div className="sheet-secondary">
          <button type="button" disabled={followed} onClick={onFollow}>
            Suivre cette grille
          </button>
          <button type="button" onClick={onEdit}>
            Régler le cadre
          </button>
          <button type="button" className={armed ? 'danger armed' : 'danger'} onClick={() => (armed ? onRemove() : setArmed(true))}>
            {armed ? 'Sûr ? Retirer la grille' : 'Retirer la grille'}
          </button>
        </div>
        <div className="sheet-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="primary">
            Enregistrer
          </button>
        </div>
      </form>
    </Sheet>
  )
}

/**
 * Le bandeau des grilles du patron, au-dessus du conteneur : une pastille par grille (la suivie est signalée),
 * « ＋ Grille » pour en poser une autre (le seul endroit où l'on en ajoute), « ✏️ Dessiner » pour gribouiller sur la page
 * entière. Toucher une pastille ouvre sa fiche.
 */
export function GridChips({ grids, activeId, adding, canAdd, onAdd, drawing, onDraw, onFollow, onRename, onEdit, onRemove }: GridChipsProps) {
  const [openId, setOpenId] = useState<string | null>(null)
  const open = grids.find((grid) => grid.id === openId)
  const close = () => setOpenId(null)

  return (
    <>
      <div className="grid-chips" role="group" aria-label="Grilles du patron">
        {grids.map((grid) => (
          <button
            key={grid.id}
            type="button"
            className="chip"
            aria-pressed={!adding && grid.id === activeId}
            disabled={adding || drawing}
            onClick={() => setOpenId(grid.id)}
          >
            {grid.id === activeId ? `${grid.name} · suivie` : grid.name}
          </button>
        ))}
        {adding ? (
          <button type="button" className="chip" aria-pressed="true">
            Nouvelle grille
          </button>
        ) : (
          <button type="button" className="chip" aria-label="Ajouter une grille" disabled={!canAdd || drawing} onClick={onAdd}>
            <span aria-hidden="true">＋ Grille</span>
          </button>
        )}
        <button type="button" className="chip" aria-label="Dessiner sur le PDF" aria-pressed={drawing} disabled={!canAdd || adding || drawing} onClick={onDraw}>
          <span aria-hidden="true">✏️ Dessiner</span>
        </button>
      </div>
      {open && (
        <GridSheet
          grid={open}
          followed={open.id === activeId}
          onFollow={() => {
            onFollow(open.id)
            close()
          }}
          onRename={(name) => onRename(open.id, name)}
          onEdit={() => {
            onEdit(open.id)
            close()
          }}
          onRemove={() => {
            onRemove(open.id)
            close()
          }}
          onClose={close}
        />
      )}
    </>
  )
}
