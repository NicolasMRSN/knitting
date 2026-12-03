import { useState, type FormEvent } from 'react'
import type { Counter, TrackerEvent } from '../../domain/counters'
import { Sheet } from '../../ui/Sheet'
import { counterSummary } from './describeCounter'

interface CounterSheetProps {
  readonly counter: Counter
  readonly onEvent: (event: TrackerEvent) => void
  readonly onClose: () => void
}

/** Fiche d'un compteur : renommer, remettre à zéro, supprimer (en deux taps, jamais par accident). */
export function CounterSheet({ counter, onEvent, onClose }: CounterSheetProps) {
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
    <Sheet title={counter.name} onClose={onClose}>
      <form onSubmit={handleSubmit} className="sheet-form">
        <label>
          Nom
          <input type="text" value={name} maxLength={40} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </label>
        <p className="sheet-info">{counterSummary(counter)}</p>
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
