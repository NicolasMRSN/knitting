import { useState, type FormEvent } from 'react'
import { gridRow, type PageGrid } from '../../domain/pagegrid'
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
  readonly onFollow: (id: string) => void
  readonly onRename: (id: string, name: string) => void
  readonly onEdit: (id: string) => void
  readonly onRemove: (id: string) => void
  /** Lie ou délie deux grilles tricotées sur les mêmes rangs. */
  readonly onLink: (id: string, otherId: string, linked: boolean) => void
  /** Corrige les rangs tricotés sur une grille. */
  readonly onDone: (id: string, done: number) => void
  /** Le crayon de la grille affichée, fixé à droite de la liste ; absent tant qu'il n'y a pas de grille. */
  readonly pencil?: { readonly active: boolean; readonly disabled: boolean; readonly onToggle: () => void }
}

interface GridSheetProps {
  readonly grid: PageGrid
  readonly others: readonly PageGrid[]
  readonly onLink: (otherId: string, linked: boolean) => void
  readonly onDone: (done: number) => void
  readonly followed: boolean
  readonly onFollow: () => void
  readonly onRename: (name: string) => void
  readonly onEdit: () => void
  readonly onRemove: () => void
  readonly onClose: () => void
}

/** Un nombre qu'on corrige d'un cran, avec ses bornes. */
function PlaceStepper({ label, value, canLess, canMore, onStep }: { label: string; value: number; canLess: boolean; canMore: boolean; onStep: (step: number) => void }) {
  return (
    <div className="place-step">
      <span>{label}</span>
      <button type="button" aria-label={`${label} : moins`} disabled={!canLess} onClick={() => onStep(-1)}>
        −
      </button>
      <output aria-label={label}>{value}</output>
      <button type="button" aria-label={`${label} : plus`} disabled={!canMore} onClick={() => onStep(1)}>
        ＋
      </button>
    </div>
  )
}

/** Les grilles qui se tricotent sur les mêmes rangs : un seul « Rang suivant » les avance toutes. */
function SameRows({ grid, others, onLink }: { grid: PageGrid; others: readonly PageGrid[]; onLink: (otherId: string, linked: boolean) => void }) {
  const title = 'Se tricote sur les mêmes rangs que'
  return (
    <>
      <h3 className="sheet-label">{title}</h3>
      <div role="group" aria-label={title}>
        {others.map((other) => (
          <label key={other.id} className="sheet-check">
            <input type="checkbox" checked={grid.link !== undefined && other.link === grid.link} onChange={(event) => onLink(other.id, event.target.checked)} />
            {other.name}
          </label>
        ))}
      </div>
      <p className="sheet-info">Grilles cochées : un seul appui sur « Rang suivant » les avance toutes et compte un seul rang.</p>
    </>
  )
}

/** La place dans la grille, à corriger sans toucher au rang du projet. */
function Place({ grid, onDone }: { grid: PageGrid; onDone: (done: number) => void }) {
  const current = gridRow(grid)
  return (
    <>
      <h3 className="sheet-label">Corriger ma place (sans toucher au grand « Rang »)</h3>
      <PlaceStepper label="Rang de la grille" value={current} canLess={current > 1} canMore={current < grid.rows} onStep={(step) => onDone(grid.done + step)} />
      <PlaceStepper label="Rangs tricotés ici" value={grid.done} canLess={grid.done > 0} canMore onStep={(step) => onDone(grid.done + step)} />
    </>
  )
}

/** Fiche d'une grille : ses liens, sa place ; la renommer, régler son cadre, la retirer en deux appuis. */
function GridSheet({ grid, others, followed, onFollow, onRename, onEdit, onRemove, onLink, onDone, onClose }: GridSheetProps) {
  const [name, setName] = useState(grid.name)
  const [armed, setArmed] = useState(false)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (name.trim() !== '' && name.trim() !== grid.name) onRename(name)
    onClose()
  }

  return (
    <Sheet title={`Grille : ${grid.name}`} onClose={onClose}>
      {others.length > 0 && <SameRows grid={grid} others={others} onLink={onLink} />}
      <Place grid={grid} onDone={onDone} />
      <form onSubmit={handleSubmit} className="sheet-form">
        <label>
          Nom
          <input type="text" value={name} maxLength={MAX_GRID_NAME} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </label>
        <p className="sheet-info">
          {followed
            ? 'Cette grille est suivie : son rang et sa colonne sont marqués.'
            : 'Une seule grille est suivie à la fois. Chaque grille garde sa place.'}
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
 * « ＋ Grille » pour en poser une autre (le seul endroit où l'on en ajoute). Toucher une autre grille la suit tout de suite (sans confirmation) ; toucher la grille suivie ouvre sa fiche
 * (renommer, régler le cadre, retirer). Le crayon est hors de la liste : elle défile, lui reste à l'écran.
 */
export function GridChips({ grids, activeId, adding, canAdd, onAdd, onFollow, onRename, onEdit, onRemove, onLink, onDone, pencil }: GridChipsProps) {
  const [openId, setOpenId] = useState<string | null>(null)
  const open = grids.find((grid) => grid.id === openId)
  const close = () => setOpenId(null)

  return (
    <>
      <div className="grid-row">
        <div className="grid-chips" role="group" aria-label="Grilles du patron">
          {grids.map((grid) => (
            <button
              key={grid.id}
              type="button"
              className="chip"
              aria-pressed={!adding && grid.id === activeId}
              disabled={adding}
              onClick={() => (grid.id === activeId ? setOpenId(grid.id) : onFollow(grid.id))}
            >
              {grid.link !== undefined && <span aria-hidden="true">🔗 </span>}
              {grid.id === activeId ? `${grid.name} · suivie` : grid.name}
              {grid.link !== undefined && <span className="visually-hidden">, liée</span>}
            </button>
          ))}
          {adding ? (
            <button type="button" className="chip" aria-pressed="true">
              Nouvelle grille
            </button>
          ) : (
            <button type="button" className="chip" aria-label="Ajouter une grille" disabled={!canAdd} onClick={onAdd}>
              <span aria-hidden="true">＋ Grille</span>
            </button>
          )}
        </div>
        {pencil && (
          <button
            type="button"
            className="grid-draw"
            aria-label="Dessiner sur la grille"
            aria-pressed={pencil.active}
            disabled={pencil.disabled}
            onClick={pencil.onToggle}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && pencil.active) pencil.onToggle()
            }}
          >
            <span aria-hidden="true">✏️</span>
          </button>
        )}
      </div>
      {open && (
        <GridSheet
          grid={open}
          others={grids.filter((grid) => grid.id !== open.id)}
          followed={open.id === activeId}
          onLink={(otherId, linked) => onLink(open.id, otherId, linked)}
          onDone={(done) => onDone(open.id, done)}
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
