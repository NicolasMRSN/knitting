import type { ProjectRepository, RowMarkerMode } from '../../domain/projects'
import { BackupControls } from '../backup/BackupControls'
import { ChartView } from '../chart/ChartView'
import { DEMO_CHART, createDemoProject } from '../chart/demoChart'
import { useProject } from './useProject'

const NEXT_MODE: Record<RowMarkerMode, RowMarkerMode> = { band: 'inverted', inverted: 'off', off: 'band' }
const MODE_LABEL: Record<RowMarkerMode, string> = { band: 'Bande', inverted: 'Inversé', off: 'Aucun' }
const MODE_ICON: Record<RowMarkerMode, string> = { band: '◐', inverted: '◑', off: '○' }

interface TrackerProps {
  readonly repository: ProjectRepository
}

/** Suivi : rang −/＋, grille zoomable avec marqueur de rang et colonne. Tout est enregistré à chaque tap. */
export function Tracker({ repository }: TrackerProps) {
  const { project, saveError, dispatch, patch, replace } = useProject(repository, createDemoProject)

  if (!project) {
    return (
      <section aria-label="Suivi du rang" className="tracker">
        <p role="status">Chargement du projet…</p>
      </section>
    )
  }

  const { tracker, rowMode } = project
  return (
    <section aria-label="Suivi du rang" className="tracker">
      <header className="tracker-head">
        <h1>
          Rang {tracker.row} <small>/ {tracker.totalRows}</small>
        </h1>
        <button
          type="button"
          className="mode-button"
          aria-label={`Marqueur de rang : ${MODE_LABEL[rowMode].toLowerCase()}. Changer de mode`}
          onClick={() => patch({ rowMode: NEXT_MODE[rowMode] })}
        >
          {MODE_ICON[rowMode]} {MODE_LABEL[rowMode]}
        </button>
      </header>
      {saveError && (
        <p role="alert" className="save-error">
          {saveError}
        </p>
      )}
      <ChartView
        chart={DEMO_CHART}
        markers={project.markers}
        overrides={project.overrides}
        showRunCounts={project.showRunCounts}
        row={tracker.row}
        stitch={tracker.stitch}
        mode={rowMode}
        onSelectColumn={(stitch) => dispatch({ type: 'SET_COLUMN', stitch })}
      />
      <div className="actions">
        <button type="button" aria-label="Rang précédent" onClick={() => dispatch({ type: 'PREV_ROW' })} disabled={tracker.row <= 1}>
          −
        </button>
        <button type="button" className="primary" onClick={() => dispatch({ type: 'NEXT_ROW' })} disabled={tracker.row >= tracker.totalRows}>
          Rang suivant ＋
        </button>
      </div>
      <BackupControls repository={repository} project={project} onImported={replace} />
    </section>
  )
}
