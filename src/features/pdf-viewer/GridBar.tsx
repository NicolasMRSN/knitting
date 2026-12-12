import { useState } from 'react'
import { interiorLines, type Axis, type GridProposal } from '../../domain/pagegrid'
import type { GridSetup, GridSetupApi } from './useGridSetup'

/** Suivi : la colonne marquée dans la grille du projet (colonne 1 à droite, on avance vers la gauche). */
export interface GridTracking {
  readonly column: number
  readonly columns: number
  readonly onColumn: (column: number) => void
}

interface GridBarProps {
  readonly setup: GridSetup | null
  readonly api: Pick<GridSetupApi, 'cancel' | 'detectGrid' | 'setCounts' | 'setCorrecting' | 'selectLine' | 'addLine' | 'removeLine' | 'save' | 'remove'>
  readonly tracking: GridTracking | null
}

/** Un nombre entier de 1 ou plus : le reste d'une saisie en cours (champ vide, « 0 », « 1.5 ») n'est pas encore une valeur. */
const wholeCount = (text: string): number | null => (/^\d+$/.test(text) && Number(text) >= 1 ? Number(text) : null)

/** Colonnes ou rangs : on tape le nombre, et − / ＋ corrigent d'un cran. */
function Stepper({ label, value, noun, onChange }: { label: string; value: number; noun: string; onChange: (value: number) => void }) {
  // Le texte tapé n'est gardé que pendant la saisie : un champ vidé ne doit pas forcer une valeur.
  const [draft, setDraft] = useState<string | null>(null)
  const type = (text: string) => {
    setDraft(text)
    const count = wholeCount(text)
    if (count !== null) onChange(count)
  }
  return (
    <div className="grid-step">
      <label htmlFor={`grid-${noun}`}>{label}</label>
      <button type="button" aria-label={`Moins de ${noun}`} onClick={() => onChange(value - 1)}>
        −
      </button>
      <input
        id={`grid-${noun}`}
        type="number"
        inputMode="numeric"
        min={1}
        value={draft ?? value}
        onChange={(event) => type(event.target.value)}
        onBlur={() => setDraft(null)}
      />
      <button type="button" aria-label={`Plus de ${noun}`} onClick={() => onChange(value + 1)}>
        ＋
      </button>
    </div>
  )
}

const AXIS_NAMES: Record<Axis, { readonly add: string; readonly addLabel: string }> = {
  column: { add: '＋ Colonne ici', addLabel: 'Ajouter une colonne ici' },
  row: { add: '＋ Rang ici', addLabel: 'Ajouter un rang ici' },
}

/**
 * Les lignes de la grille, une à une (80 colonnes = trop de poignées pour un doigt) : on choisit le côté et la ligne, la poignée
 * de la page la déplace ; on peut couper la case qui la suit en deux, ou retirer la ligne pour fusionner deux cases.
 */
function LineBar({ proposal, axis, line, api }: { proposal: GridProposal; axis: Axis; line: number; api: GridBarProps['api'] }) {
  const count = interiorLines(proposal, axis)
  return (
    <div className="grid-lines-bar">
      <p className="grid-legend">
        <strong>Ligne bleue : la ligne que vous corrigez.</strong> Glissez sa pastille pour la remettre au bon endroit, ou passez à une autre avec ◀ ▶.
      </p>
      <div className="grid-axis" role="group" aria-label="Lignes à régler">
        {(['column', 'row'] as const).map((side) => (
          <button key={side} type="button" aria-pressed={axis === side} onClick={() => api.selectLine(side, line)}>
            {side === 'column' ? 'Colonnes' : 'Rangs'}
          </button>
        ))}
      </div>
      <div className="grid-line-pick">
        <button type="button" aria-label="Ligne précédente" disabled={line <= 1} onClick={() => api.selectLine(axis, line - 1)}>
          ◀
        </button>
        <output aria-label="Ligne en cours">{count === 0 ? 'Aucune ligne' : `Ligne ${line} / ${count}`}</output>
        <button type="button" aria-label="Ligne suivante" disabled={line >= count} onClick={() => api.selectLine(axis, line + 1)}>
          ▶
        </button>
      </div>
      <div className="grid-buttons">
        <button type="button" aria-label={AXIS_NAMES[axis].addLabel} onClick={api.addLine}>
          {AXIS_NAMES[axis].add}
        </button>
        <button type="button" disabled={count === 0} onClick={api.removeLine}>
          Retirer cette ligne
        </button>
      </div>
      <button type="button" onClick={() => api.setCorrecting(false)}>
        Fermer la correction
      </button>
    </div>
  )
}

function ManualBar({
  proposal,
  notice,
  editingId,
  axis,
  line,
  correcting = false,
  api,
}: {
  proposal: GridProposal
  notice: string | null
  editingId: string | null
  axis: Axis
  line: number
  correcting?: boolean | undefined
  api: GridBarProps['api']
}) {
  const [removing, setRemoving] = useState(false)
  return (
    <>
      {notice && <p>{notice}</p>}
      <div className="grid-steps">
        <Stepper label="Colonnes" noun="colonnes" value={proposal.columns} onChange={(columns) => api.setCounts(columns, proposal.rows)} />
        <Stepper label="Rangs" noun="rangs" value={proposal.rows} onChange={(rows) => api.setCounts(proposal.columns, rows)} />
      </div>
      {correcting ? (
        <LineBar proposal={proposal} axis={axis} line={line} api={api} />
      ) : (
        <button type="button" onClick={() => api.setCorrecting(true)}>
          Corriger une ligne mal placée
        </button>
      )}
      <button type="button" className="primary" onClick={api.detectGrid}>
        <span aria-hidden="true">↻ </span>Chercher à nouveau
      </button>
      <div className="grid-buttons">
        <button type="button" onClick={api.cancel}>
          Annuler
        </button>
        {editingId !== null && (
          <button type="button" className={removing ? 'danger armed' : 'danger'} onClick={() => (removing ? api.remove() : setRemoving(true))}>
            {removing ? 'Sûr ? Retirer la grille' : 'Retirer la grille'}
          </button>
        )}
        <button type="button" className="primary" onClick={api.save}>
          Utiliser cette grille
        </button>
      </div>
    </>
  )
}


/** La colonne marquée dans la grille suivie, toujours à portée : ▶ ◀ (colonne 1 à droite, on avance vers la gauche). */
export function ColumnBar({ tracking }: { tracking: GridTracking }) {
  return (
    <div className="grid-bar grid-bar-track">
      <button type="button" aria-label="Colonne précédente (vers la droite)" disabled={tracking.column <= 1} onClick={() => tracking.onColumn(tracking.column - 1)}>
        ▶
      </button>
      <output aria-label="Colonne en cours">{`Colonne ${tracking.column} / ${tracking.columns}`}</output>
      <button
        type="button"
        aria-label="Colonne suivante (vers la gauche)"
        disabled={tracking.column >= tracking.columns}
        onClick={() => tracking.onColumn(tracking.column + 1)}
      >
        ◀
      </button>
    </div>
  )
}

/**
 * Sous la page du PDF : selon l'étape de l'ajout d'une grille (recherche automatique, puis réglage : coins à ajuster au doigt,
 * colonnes et rangs, « Chercher à nouveau »), ou la colonne marquée une fois la grille en place. Rien d'autre qu'un bouton : jamais un geste seul.
 */
export function GridBar({ setup, api, tracking }: GridBarProps) {
  if (setup?.phase === 'detecting') {
    return (
      <div className="grid-bar">
        <p role="status">Recherche de la grille…</p>
        <div className="grid-buttons">
          <button type="button" onClick={api.cancel}>
            Annuler
          </button>
        </div>
      </div>
    )
  }
  if (setup?.phase === 'manual') {
    return (
      <div className="grid-bar">
        <ManualBar {...setup} api={api} />
      </div>
    )
  }
  return tracking ? <ColumnBar tracking={tracking} /> : null
}
