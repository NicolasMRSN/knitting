import { gridRow, type PageGrid } from '../../domain/pagegrid'

/** La colonne marquée dans la grille du projet (colonne 1 à droite, on avance vers la gauche). */
export interface ColumnControls {
  readonly column: number
  readonly columns: number
  readonly onColumn: (column: number) => void
}

interface RowActionsProps {
  readonly canGoBack: boolean
  readonly canGoOn: boolean
  readonly onPrevious: () => void
  readonly onNext: () => void
  /** La grille suivie d'un patron écrit : « Rang suivant » dit où l'on en est dedans. */
  readonly grid?: Pick<PageGrid, 'name' | 'rows' | 'done'> | undefined
  /** La grille est à l'écran avec sa colonne marquée : ▶ ◀ encadrent les boutons de rang. */
  readonly column?: ColumnControls | undefined
}

/**
 * La rangée « − / Rang suivant ＋ ». Sous la grille suivie, elle porte aussi les flèches de colonne (retour QA : le
 * bouton remplace la barre « Colonne x / n ») ; sans grille à l'écran, les deux boutons de rang seuls.
 */
export function RowActions({ canGoBack, canGoOn, onPrevious, onNext, grid, column }: RowActionsProps) {
  return (
    <div className={column ? 'actions with-column' : 'actions'}>
      {column && (
        <button type="button" aria-label="Colonne précédente (vers la droite)" disabled={column.column <= 1} onClick={() => column.onColumn(column.column - 1)}>
          ▶
        </button>
      )}
      <button type="button" aria-label="Rang précédent" onClick={onPrevious} disabled={!canGoBack}>
        −
      </button>
      <button type="button" className="primary" onClick={onNext} disabled={!canGoOn}>
        Rang suivant ＋
        {grid && (
          <small className="next-detail">
            <span>{grid.name} :</span> <span>{`rang ${gridRow(grid)} / ${grid.rows} · ${grid.done} tricoté${grid.done > 1 ? 's' : ''}`}</span>
          </small>
        )}
      </button>
      {column && (
        <>
          <button
            type="button"
            aria-label="Colonne suivante (vers la gauche)"
            disabled={column.column >= column.columns}
            onClick={() => column.onColumn(column.column + 1)}
          >
            ◀
          </button>
          {/* Le numéro se lit sur la grille ; il n'est plus écrit ici, mais reste annoncé. */}
          <output aria-label="Colonne en cours" className="visually-hidden">{`Colonne ${column.column} / ${column.columns}`}</output>
        </>
      )}
    </div>
  )
}
