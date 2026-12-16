import { MARK_COLOR_NAMES, type GridMarks } from '../../domain/pagegrid'
import { MarkColorPicker } from './MarkColorPicker'
import { OpacityField } from './OpacityField'
import type { SimilarState } from './useSimilarCells'

/** La reconnaissance des cases semblables : la case choisie, la recherche, la proposition à corriger puis à valider. */
export interface SimilarControls {
  /** La case choisie (« rang,colonne »), `null` tant qu'on n'en a pas touché. */
  readonly picked: string | null
  readonly state: SimilarState
  readonly onFind: () => void
  readonly onTolerance: (tolerance: number) => void
  /** Colore la proposition, dans la couleur choisie. */
  readonly onApply: () => void
  readonly onCancel: () => void
}

interface GridPaintPanelProps {
  /** Toutes les grilles du patron ; on colore celle qui est choisie. */
  readonly grids: readonly { readonly id: string; readonly name: string }[]
  readonly gridId: string
  readonly onGrid: (id: string) => void
  /** La couleur qui sert, « #rrggbb » : de la palette ou au choix. */
  readonly color: string
  readonly marks: GridMarks | undefined
  readonly showRuns: boolean
  /** Opacité des cases de la couleur qui sert, en pourcentage. */
  readonly opacity: number
  readonly onOpacity: (opacity: number) => void
  readonly onColor: (color: string) => void
  readonly onToggleRuns: (show: boolean) => void
  /** Efface les cases de cette couleur. */
  readonly onClear: (color: string) => void
  readonly onClose: () => void
  readonly similar?: SimilarControls
}

const plural = (count: number): string => `${count} case${count > 1 ? 's' : ''}`

/** « rang 4, colonne 6 » pour une case « 4,6 ». */
const describeCell = (key: string): string => {
  const [row, column] = key.split(',')
  return `rang ${row}, colonne ${column}`
}

function SimilarSection({ similar, colorName }: { similar: SimilarControls; colorName: string }) {
  const { picked, state } = similar
  if (state.phase === 'proposal') {
    const count = state.cells.length
    return (
      <div className="magic-similar">
        <p role="status" aria-label="Cases trouvées" className="magic-found">
          <strong>{`🪄 ${count} case${count > 1 ? 's' : ''} trouvée${count > 1 ? 's' : ''}`}</strong>
        </p>
        <label className="magic-tolerance">
          <span>Tolérance</span>
          <span className="magic-tolerance-ends" aria-hidden="true">
            <span>Plus strict</span>
            <span>Plus large</span>
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={state.tolerance}
            aria-label="Tolérance"
            onChange={(event) => similar.onTolerance(Number(event.target.value))}
          />
        </label>
        <p className="magic-hint">Touchez une case pour l’ajouter ou la retirer à la main.</p>
        <div className="magic-similar-buttons">
          <button type="button" onClick={similar.onCancel}>
            Annuler
          </button>
          <button type="button" className="primary" disabled={count === 0} onClick={similar.onApply}>
            {`Colorier en ${colorName.toLowerCase()}`}
          </button>
        </div>
      </div>
    )
  }
  if (state.phase === 'searching') {
    return (
      <div className="magic-similar">
        <p role="status">Comparaison des cases…</p>
        <button type="button" onClick={similar.onCancel}>
          Annuler
        </button>
      </div>
    )
  }
  if (picked === null) return null
  return (
    <div className="magic-similar">
      {state.phase === 'error' && <p role="alert">Impossible de comparer les cases de cette page.</p>}
      <p className="magic-hint">{`Case choisie : ${describeCell(picked)}.`}</p>
      <button type="button" className="primary" onClick={similar.onFind}>
        <span aria-hidden="true">🪄 </span>Reconnaître les cases semblables
      </button>
    </div>
  )
}

/**
 * 🪄 sur une grille du PDF : on ne reconnaît pas les symboles (ADR-0007), les cases se colorent à la main, une
 * par une, en les touchant dans le conteneur de la grille. Le panneau garde les couleurs, le nombre des suites et « Tout effacer ».
 */
export function GridPaintPanel({ grids, gridId, onGrid, color, marks, showRuns, opacity, onOpacity, onColor, onToggleRuns,onClear, onClose, similar }: GridPaintPanelProps) {
  const gridName = grids.find((candidate) => candidate.id === gridId)?.name ?? ''
  const colorName = MARK_COLOR_NAMES[color] ?? color
  const count = Object.values(marks ?? {}).filter((value) => value === color).length
  return (
    <section className="magic-panel grid-paint" aria-label="Marqueurs magiques">
      <div className="magic-head">
        <strong>🪄 Marqueurs magiques</strong>
        <button type="button" className="magic-close" onClick={onClose}>
          Terminer
        </button>
      </div>
      {grids.length > 1 && (
        <div role="group" aria-label="Grille à colorier" className="magic-chips">
          {grids.map((candidate) => (
            <button key={candidate.id} type="button" className="magic-chip" aria-pressed={candidate.id === gridId} onClick={() => onGrid(candidate.id)}>
              {candidate.name}
            </button>
          ))}
        </div>
      )}
      <MarkColorPicker color={color} marks={marks} onColor={onColor} />
      <OpacityField name={colorName.toLowerCase()} value={opacity} onChange={onOpacity} />
      {similar?.state.phase !== 'proposal' && (
        <p role="status" className="magic-hint">
          {`${colorName} : touchez une case de « ${gridName} » pour la colorer, retouchez-la pour l’enlever.`}
          {count > 0 && ` ${plural(count)} en ${colorName.toLowerCase()}.`}
        </p>
      )}
      {similar && <SimilarSection similar={similar} colorName={colorName} />}
      <label className="magic-numbers">
        <input type="checkbox" checked={showRuns} onChange={(event) => onToggleRuns(event.target.checked)} />
        Afficher le nombre de cases sur les suites de plus de 3
      </label>
      {/* Pendant une proposition, ses cases de la même couleur resteraient à l'écran : effacer semblerait sans effet. */}
      <button type="button" className="danger" disabled={count === 0 || similar?.state.phase === 'proposal'} onClick={() => onClear(color)}>
        {`Tout effacer (${colorName})`}
      </button>
    </section>
  )
}
