import { useTracker } from './useTracker'

/** Squelette du suivi : le rang courant et les boutons rang −/＋. La grille et les compteurs arrivent ensuite (maquette validée). */
export function Tracker() {
  const [state, dispatch] = useTracker({ totalRows: 48, totalStitches: 40 })
  return (
    <section aria-label="Suivi du rang" className="tracker">
      <h1>
        Rang {state.row} <small>/ {state.totalRows}</small>
      </h1>
      <div className="actions">
        <button type="button" aria-label="Rang précédent" onClick={() => dispatch({ type: 'PREV_ROW' })} disabled={state.row <= 1}>
          −
        </button>
        <button type="button" className="primary" onClick={() => dispatch({ type: 'NEXT_ROW' })} disabled={state.row >= state.totalRows}>
          Rang suivant ＋
        </button>
      </div>
    </section>
  )
}
