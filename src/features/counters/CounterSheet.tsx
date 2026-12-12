import { useState, type FormEvent } from 'react'
import type { Counter, TrackerEvent } from '../../domain/counters'
import { Sheet } from '../../ui/Sheet'
import { GridSource, LinkChecks, type CountedGrid } from './CounterFields'
import { counterSummary } from './describeCounter'

interface CounterSheetProps {
  readonly counter: Counter
  /** Les autres compteurs, que l'on peut lier à celui-ci. */
  readonly others?: readonly Counter[]
  readonly grids?: readonly CountedGrid[]
  readonly onEvent: (event: TrackerEvent) => void
  readonly onClose: () => void
}

/** Fiche d'un compteur : liens et rangs comptés (appliqués aussitôt), renommer, remettre à zéro, supprimer en deux taps. */
export function CounterSheet({ counter, others = [], grids = [], onEvent, onClose }: CounterSheetProps) {
  const [name, setName] = useState(counter.name)
  const [armed, setArmed] = useState(false)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (name.trim() !== '' && name.trim() !== counter.name) onEvent({ type: 'RENAME_COUNTER', id: counter.id, name })
    onClose()
  }

  const handleReset = () => {
    onEvent({ type: 'RESET', id: counter.id })
    onClose()
  }

  const handleRemove = () => {
    if (!armed) return setArmed(true)
    onEvent({ type: 'REMOVE_COUNTER', id: counter.id })
    onClose()
  }

  return (
    <Sheet title={`Compteur : ${counter.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="sheet-form">
        <label>
          Nom
          <input type="text" value={name} maxLength={40} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </label>
        <p className="sheet-info">{counterSummary(counter)}</p>
        {counter.kind !== 'manual' && (
          <GridSource
            grids={grids}
            value={counter.gridId ?? ''}
            onChange={(gridId) => onEvent({ type: 'SET_COUNTER_GRID', id: counter.id, gridId: gridId === '' ? null : gridId })}
          />
        )}
        <LinkChecks
          others={others}
          checked={(other) => counter.link !== undefined && other.link === counter.link}
          onToggle={(other, linked) => onEvent({ type: 'LINK_COUNTERS', id: counter.id, other: other.id, linked })}
        />
        <div className="sheet-secondary">
          <button type="button" onClick={handleReset}>
            ↺ Remettre à zéro
          </button>
          <button type="button" className={armed ? 'danger armed' : 'danger'} onClick={handleRemove}>
            {armed ? 'Confirmer la suppression' : '🗑 Supprimer'}
          </button>
        </div>
        <div className="sheet-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="primary">
            Enregistrer
          </button>
        </div>
      </form>
    </Sheet>
  )
}
