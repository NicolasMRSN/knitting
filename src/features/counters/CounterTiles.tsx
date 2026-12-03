import type { Counter, TrackerEvent } from '../../domain/counters'
import { describeCounter } from './describeCounter'

interface CounterTilesProps {
  readonly counters: readonly Counter[]
  readonly row: number
  /** Rappels déjà acquittés sur ce rang (voir `reminderKey`). */
  readonly dismissed: ReadonlySet<string>
  readonly onEvent: (event: TrackerEvent) => void
  /** Toucher une tuile ouvre sa fiche : renommer, remettre à zéro, supprimer. */
  readonly onOpen: (counter: Counter) => void
}

/** Les compteurs en tuiles : la valeur en grand, − et ＋ seulement pour les compteurs manuels (≥ 44 px). */
export function CounterTiles({ counters, row, dismissed, onEvent, onOpen }: CounterTilesProps) {
  if (counters.length === 0) {
    return <p className="empty-note">Aucun compteur. Touchez « ＋ Compteur » pour en créer un.</p>
  }
  return (
    <ul className="tiles" aria-label="Compteurs">
      {counters.map((counter) => {
        const view = describeCounter(counter, row, dismissed)
        const shown = view.outOf ? `${view.value} sur ${view.outOf}` : view.value
        const label = `${counter.name} : ${shown}${view.info ? `, ${view.info}` : ''}. Modifier ou supprimer`
        return (
          <li key={counter.id} className={view.due ? 'tile due' : 'tile'}>
            <button type="button" className="tile-main" aria-label={label} onClick={() => onOpen(counter)}>
              <span className="tile-name">{counter.name} ⋯</span>
              <span className="tile-value" aria-hidden="true">
                {view.value}
                {view.outOf && <small>/{view.outOf}</small>}
              </span>
              {view.info && (
                <span className="tile-info" aria-hidden="true">
                  {view.info}
                </span>
              )}
            </button>
            {view.adjustable && (
              <div className="tile-adjust">
                <button type="button" aria-label={`Retirer 1 à ${counter.name}`} onClick={() => onEvent({ type: 'DECREMENT', id: counter.id })}>
                  −
                </button>
                <button
                  type="button"
                  className="plus"
                  aria-label={`Ajouter 1 à ${counter.name}`}
                  onClick={() => onEvent({ type: 'INCREMENT', id: counter.id })}
                >
                  ＋
                </button>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
