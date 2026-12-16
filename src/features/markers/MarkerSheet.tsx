import type { MarkerStyle, RowMarkerMode } from '../../domain/projects'
import { Sheet } from '../../ui/Sheet'

/** La palette proposée d'emblée ; « ＋ » ouvre le nuancier du téléphone pour n'importe quelle autre couleur. */
const PALETTE: Readonly<Record<string, string>> = {
  '#f2b705': 'jaune',
  '#d9663f': 'orange',
  '#7846a0': 'violet',
  '#3a78c2': 'bleu',
  '#2f5d62': 'vert',
  '#1f1a24': 'noir',
}

const MODES: readonly (readonly [RowMarkerMode, string])[] = [
  ['band', 'Surligné'],
  ['inverted', 'Inversé'],
  ['off', 'Masqué'],
]

function Swatches({ label, color, onColor }: { label: string; color: string; onColor: (color: string) => void }) {
  const offered = Object.keys(PALETTE)
  const colors = offered.includes(color) ? offered : [...offered, color]
  return (
    <>
      <h3 className="sheet-label">{label}</h3>
      <div className="magic-swatches" role="group" aria-label={label}>
        {colors.map((entry) => (
          <button
            key={entry}
            type="button"
            className="magic-swatch"
            style={{ background: entry }}
            aria-label={PALETTE[entry] ?? entry}
            aria-pressed={entry === color}
            onClick={() => onColor(entry)}
          />
        ))}
        <span className="magic-swatch magic-swatch-more marker-other">
          <input type="color" aria-label={`${label} : autre couleur`} value={color} onChange={(event) => onColor(event.target.value)} />
        </span>
      </div>
    </>
  )
}

interface MarkerSheetProps {
  readonly style: MarkerStyle
  readonly mode: RowMarkerMode
  /** Le rang du projet : il dit laquelle des deux couleurs de voile sert en ce moment. */
  readonly row: number
  readonly columnHidden: boolean
  readonly onStyle: (patch: Partial<MarkerStyle>) => void
  readonly onMode: (mode: RowMarkerMode) => void
  readonly onColumnHidden: (hidden: boolean) => void
  readonly onClose: () => void
}

const COLUMN_MODES: readonly (readonly [boolean, string])[] = [
  [false, 'Affiché'],
  [true, 'Masqué'],
]

/** « 🎨 Marqueurs » : le mode des marqueurs de rang et de colonne, et leurs couleurs (retour QA). */
export function MarkerSheet({ style, mode, row, columnHidden, onStyle, onMode, onColumnHidden, onClose }: MarkerSheetProps) {
  const now = (odd: boolean) => ((row % 2 === 1) === odd ? ' (en ce moment)' : '')
  return (
    <Sheet title="Marqueurs" onClose={onClose}>
      <h3 className="sheet-label">Marqueur de rang</h3>
      <div className="sheet-segments" role="group" aria-label="Marqueur de rang">
        {MODES.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={mode === value} onClick={() => onMode(value)}>
            {label}
          </button>
        ))}
      </div>
      {mode === 'band' && <Swatches label="Couleur du rang" color={style.rowColor} onColor={(rowColor) => onStyle({ rowColor })} />}
      {mode === 'inverted' && (
        <>
          <p className="sheet-info">Le rang en cours reste nu, le reste est voilé.</p>
          <label className="sheet-check">
            <input type="checkbox" checked={style.parity} onChange={(event) => onStyle({ parity: event.target.checked })} />
            Changer de couleur : rang pair / impair
          </label>
          {style.parity ? (
            <>
              <Swatches label={`Voile des rangs impairs${now(true)}`} color={style.oddColor} onColor={(oddColor) => onStyle({ oddColor })} />
              <Swatches label={`Voile des rangs pairs${now(false)}`} color={style.evenColor} onColor={(evenColor) => onStyle({ evenColor })} />
            </>
          ) : (
            <Swatches label="Couleur du voile" color={style.veilColor} onColor={(veilColor) => onStyle({ veilColor })} />
          )}
        </>
      )}
      <h3 className="sheet-label">Marqueur de colonne</h3>
      <div className="sheet-segments" role="group" aria-label="Marqueur de colonne">
        {COLUMN_MODES.map(([value, label]) => (
          <button key={label} type="button" aria-pressed={columnHidden === value} onClick={() => onColumnHidden(value)}>
            {label}
          </button>
        ))}
      </div>
      {!columnHidden && <Swatches label="Couleur de la colonne" color={style.columnColor} onColor={(columnColor) => onStyle({ columnColor })} />}
    </Sheet>
  )
}
