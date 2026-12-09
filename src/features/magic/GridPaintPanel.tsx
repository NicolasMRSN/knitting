import { MARK_COLORS, MARK_COLOR_NAMES, type GridMarks } from '../../domain/pagegrid'

interface GridPaintPanelProps {
  /** Toutes les grilles du patron ; on colore celle qui est choisie. */
  readonly grids: readonly { readonly id: string; readonly name: string }[]
  readonly gridId: string
  readonly onGrid: (id: string) => void
  /** La couleur qui sert : une de la palette fermée. */
  readonly color: string
  readonly marks: GridMarks | undefined
  readonly showRuns: boolean
  readonly onColor: (color: string) => void
  readonly onToggleRuns: (show: boolean) => void
  /** Efface les cases de cette couleur. */
  readonly onClear: (color: string) => void
  readonly onClose: () => void
}

const plural = (count: number): string => `${count} case${count > 1 ? 's' : ''}`

/**
 * 🪄 sur une grille du PDF : on ne reconnaît pas les symboles (ADR-0007), les cases se colorent à la main, une
 * par une, en les touchant dans le conteneur de la grille. Le panneau garde la palette, le nombre des suites et « Tout effacer ».
 */
export function GridPaintPanel({ grids, gridId, onGrid, color, marks, showRuns, onColor, onToggleRuns, onClear, onClose }: GridPaintPanelProps) {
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
      <div role="group" aria-label="Couleurs" className="magic-swatches">
        {MARK_COLORS.map((entry) => (
          <button
            key={entry}
            type="button"
            className="magic-swatch"
            style={{ background: entry }}
            aria-label={`Couleur ${MARK_COLOR_NAMES[entry] ?? entry}`}
            aria-pressed={entry === color}
            onClick={() => onColor(entry)}
          />
        ))}
      </div>
      <p role="status" className="magic-hint">
        {`${colorName} : touchez une case de « ${gridName} » pour la colorer, retouchez-la pour l’enlever.`}
        {count > 0 && ` ${plural(count)} en ${colorName.toLowerCase()}.`}
      </p>
      <label className="magic-numbers">
        <input type="checkbox" checked={showRuns} onChange={(event) => onToggleRuns(event.target.checked)} />
        Afficher le nombre de cases sur les suites de plus de 3
      </label>
      <button type="button" className="danger" disabled={count === 0} onClick={() => onClear(color)}>
        {`Tout effacer (${colorName})`}
      </button>
    </section>
  )
}
