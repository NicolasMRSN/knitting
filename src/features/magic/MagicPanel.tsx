import { countMarker, countSymbol, type Chart, type MagicMarker, type Overrides } from '../../domain/charts'
import { OpacityField } from './OpacityField'
import { PALETTE, symbolLabel } from './symbols'
import type { MagicEditor } from './useMagicEditor'

interface MagicPanelProps {
  readonly chart: Chart
  readonly markers: readonly MagicMarker[]
  readonly overrides: Overrides
  readonly showRunCounts: boolean
  readonly editor: MagicEditor
  readonly onToggleNumbers: (show: boolean) => void
  readonly onClose: () => void
}

const plural = (count: number) => `${count} case${count > 1 ? 's' : ''}`

/** Phrase d'aide / d'état affichée en bas du panneau, toujours annoncée aux lecteurs d'écran. */
function statusText(props: MagicPanelProps): string {
  const { chart, markers, overrides, editor } = props
  const { session } = editor
  const selected = markers.find((marker) => marker.id === session.selectedId)
  if (selected) {
    const total = `« ${selected.name} » : ${plural(countMarker(chart, markers, overrides, selected.id))}.`
    return session.manual
      ? `${total} Case par case : touchez une case pour l'ajouter ou la retirer.`
      : total
  }
  if (session.sample) {
    const identical = countSymbol(chart, session.sample.symbolId)
    return `Exemple : ${symbolLabel(session.sample.symbolId)} · ${identical} cases identiques. Choisissez une couleur puis 🪄.`
  }
  return "Touchez une case d'exemple dans la grille, ou choisissez un marqueur."
}

/** Panneau 🪄 : colorer tous les symboles identiques, recolorer, renommer, corriger, supprimer. */
export function MagicPanel(props: MagicPanelProps) {
  const { chart, markers, showRunCounts, editor, onToggleNumbers, onClose } = props
  const { session } = editor
  const selected = markers.find((marker) => marker.id === session.selectedId)
  const activeColor = selected?.color ?? session.newColor
  const sampleCount = session.sample ? countSymbol(chart, session.sample.symbolId) : 0

  return (
    <section className="magic-panel" aria-label="Marqueurs magiques">
      <div className="magic-head">
        <strong>🪄 Marqueurs</strong>
        <label className="magic-numbers">
          <input type="checkbox" checked={showRunCounts} onChange={(event) => onToggleNumbers(event.target.checked)} />
          Nombres
        </label>
        <button type="button" className="magic-close" aria-label="Fermer les marqueurs magiques" onClick={onClose}>
          ✕
        </button>
      </div>

      <div role="group" aria-label="Marqueurs" className="magic-chips">
        <button
          type="button"
          className="magic-chip"
          aria-pressed={session.selectedId === null}
          onClick={() => editor.select(null)}
        >
          ＋ Nouveau
        </button>
        {markers.map((marker) => (
          <button
            key={marker.id}
            type="button"
            className="magic-chip"
            aria-pressed={marker.id === session.selectedId}
            onClick={() => editor.select(marker.id)}
          >
            <span className="magic-dot" style={{ background: marker.color }} aria-hidden="true" />
            {marker.name}
          </button>
        ))}
      </div>

      <div role="group" aria-label="Couleurs" className="magic-swatches">
        {PALETTE.map((entry) => (
          <button
            key={entry.color}
            type="button"
            className="magic-swatch"
            style={{ background: entry.color }}
            aria-label={`Couleur ${entry.name}`}
            aria-pressed={entry.color === activeColor}
            onClick={() => editor.chooseColor(entry.color)}
          />
        ))}
      </div>

      {selected && <OpacityField name={`« ${selected.name} »`} value={selected.opacity ?? 100} onChange={editor.setOpacity} />}

      <div className="magic-row">
        <input
          type="text"
          aria-label="Nom du marqueur"
          placeholder="Nom (ex. Mes jetés)"
          maxLength={40}
          autoComplete="off"
          value={editor.nameDraft}
          onChange={(event) => editor.rename(event.target.value)}
        />
        {selected ? (
          <>
            <button type="button" aria-pressed={session.manual} onClick={editor.toggleManual}>
              ✋ Case par case
            </button>
            <button
              type="button"
              className={editor.armed ? 'danger armed' : 'danger'}
              aria-label={editor.armed ? 'Confirmer la suppression' : 'Supprimer le marqueur'}
              onClick={editor.remove}
            >
              {editor.armed ? 'Confirmer' : '🗑'}
            </button>
          </>
        ) : (
          <button type="button" className="primary" disabled={session.sample === null} onClick={editor.apply}>
            🪄 Colorer{session.sample ? ` ${sampleCount}` : ''}
          </button>
        )}
      </div>

      <p role="status" className="magic-hint">
        {statusText(props)}
      </p>
    </section>
  )
}
