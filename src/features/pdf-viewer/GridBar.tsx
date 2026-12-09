import { useState } from 'react'
import type { GridProposal } from '../../domain/pagegrid'
import type { GridSetup, GridSetupApi } from './useGridSetup'

/** Suivi : la colonne marquée dans la grille du projet (colonne 1 à droite, on avance vers la gauche). */
export interface GridTracking {
  readonly column: number
  readonly columns: number
  readonly onColumn: (column: number) => void
}

interface GridBarProps {
  readonly setup: GridSetup | null
  readonly api: Pick<GridSetupApi, 'cancel' | 'correct' | 'dismiss' | 'detectGrid' | 'setCounts' | 'save' | 'remove'>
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

function ManualBar({ proposal, notice, editingId, api }: { proposal: GridProposal; notice: string | null; editingId: string | null; api: GridBarProps['api'] }) {
  const [removing, setRemoving] = useState(false)
  return (
    <>
      {notice && <p>{notice}</p>}
      <div className="grid-steps">
        <Stepper label="Colonnes" noun="colonnes" value={proposal.columns} onChange={(columns) => api.setCounts(columns, proposal.rows)} />
        <Stepper label="Rangs" noun="rangs" value={proposal.rows} onChange={(rows) => api.setCounts(proposal.columns, rows)} />
      </div>
      <button type="button" className="primary" onClick={api.detectGrid}>
        <span aria-hidden="true">🔍 </span>Reconnaître la grille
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
 * Sous la page du PDF : selon l'étape de l'ajout d'une grille (réglage à la main avec « Reconnaître la grille »,
 * recherche, proposition à valider), ou la colonne marquée une fois la grille en place. Rien d'autre qu'un bouton : jamais un geste seul.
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
  if (setup?.phase === 'proposal') {
    const { columns, rows } = setup.proposal
    return (
      <div className="grid-bar">
        <p>
          <span className="tag">Proposition</span> <b>{`${columns} colonnes × ${rows} rangs`}</b>. Colonne 1 à droite, rang 1 en bas.
        </p>
        <div className="grid-buttons">
          <button type="button" onClick={api.dismiss}>
            Ignorer
          </button>
          <button type="button" onClick={api.correct}>
            Ajuster
          </button>
          <button type="button" className="primary" onClick={api.save}>
            Utiliser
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
