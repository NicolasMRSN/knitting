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
  readonly api: Pick<GridSetupApi, 'cancel' | 'correct' | 'setCounts' | 'save' | 'remove'>
  readonly tracking: GridTracking | null
}

function Stepper({ label, value, noun, onChange }: { label: string; value: number; noun: string; onChange: (value: number) => void }) {
  return (
    <div className="grid-step">
      <span>{label}</span>
      <button type="button" aria-label={`Moins de ${noun}`} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output aria-label={label}>{value}</output>
      <button type="button" aria-label={`Plus de ${noun}`} onClick={() => onChange(value + 1)}>
        ＋
      </button>
    </div>
  )
}

function ManualBar({ proposal, notice, editing, api }: { proposal: GridProposal; notice: string | null; editing: boolean; api: GridBarProps['api'] }) {
  const [removing, setRemoving] = useState(false)
  return (
    <>
      {notice && <p>{notice}</p>}
      <div className="grid-steps">
        <Stepper label="Colonnes" noun="colonnes" value={proposal.columns} onChange={(columns) => api.setCounts(columns, proposal.rows)} />
        <Stepper label="Rangs" noun="rangs" value={proposal.rows} onChange={(rows) => api.setCounts(proposal.columns, rows)} />
      </div>
      <div className="grid-buttons">
        <button type="button" onClick={api.cancel}>
          Annuler
        </button>
        {editing && (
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

/**
 * Sous la page du PDF : selon l'étape de l'ajout d'une grille (recherche, proposition à valider,
 * réglage à la main), ou la colonne marquée une fois la grille en place. Rien d'autre qu'un bouton : jamais un geste seul.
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
          <button type="button" onClick={api.cancel}>
            Ignorer
          </button>
          <button type="button" onClick={api.correct}>
            Corriger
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
  if (!tracking) return null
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
