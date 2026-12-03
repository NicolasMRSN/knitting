import { useState } from 'react'
import type { RowMarkerMode } from '../chart/ChartOverlay'
import { ChartView } from '../chart/ChartView'
import { DEMO_CHART, DEMO_MARKERS } from '../chart/demoChart'
import { useTracker } from './useTracker'

const NEXT_MODE: Record<RowMarkerMode, RowMarkerMode> = { band: 'inverted', inverted: 'off', off: 'band' }
const MODE_LABEL: Record<RowMarkerMode, string> = { band: 'Bande', inverted: 'Inversé', off: 'Aucun' }
const MODE_ICON: Record<RowMarkerMode, string> = { band: '◐', inverted: '◑', off: '○' }

/** Suivi : rang −/＋, grille zoomable avec marqueur de rang et colonne. Les compteurs arrivent ensuite (maquette validée). */
export function Tracker() {
  const [state, dispatch] = useTracker({ totalRows: DEMO_CHART.rows, totalStitches: DEMO_CHART.cols })
  const [mode, setMode] = useState<RowMarkerMode>('band')
  return (
    <section aria-label="Suivi du rang" className="tracker">
      <header className="tracker-head">
        <h1>
          Rang {state.row} <small>/ {state.totalRows}</small>
        </h1>
        <button
          type="button"
          className="mode-button"
          aria-label={`Marqueur de rang : ${MODE_LABEL[mode].toLowerCase()}. Changer de mode`}
          onClick={() => setMode(NEXT_MODE[mode])}
        >
          {MODE_ICON[mode]} {MODE_LABEL[mode]}
        </button>
      </header>
      <ChartView
        chart={DEMO_CHART}
        markers={DEMO_MARKERS}
        row={state.row}
        stitch={state.stitch}
        mode={mode}
        onSelectColumn={(stitch) => dispatch({ type: 'SET_COLUMN', stitch })}
      />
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
