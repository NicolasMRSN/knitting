import type { Counter, TrackerEvent } from '../../domain/counters'
import type { CountedGrid } from './CounterFields'
import { describeCounter } from './describeCounter'

interface CounterTilesProps {
  readonly counters: readonly Counter[]
  readonly grids?: readonly CountedGrid[]
  /** Faux pour un compteur que ce rang n'a pas fait avancer : il ne demande rien. */
  readonly advanced?: (counter: Counter) => boolean
  readonly row: number
  /** Rappels déjà acquittés sur ce rang (voir `reminderKey`). */
  readonly dismissed: ReadonlySet<string>
  readonly onEvent: (event: TrackerEvent) => void
  /** Toucher une tuile ouvre sa fiche : renommer, remettre à zéro, supprimer. */
  readonly onOpen: (counter: Counter) => void
}

/** Les compteurs en tuiles : la valeur en grand, − sur tous (≥ 44 px), ＋ seulement sur les compteurs manuels. */
export function CounterTiles({ counters, grids = [], advanced = () => true, row, dismissed, onEvent, onOpen }: CounterTilesProps) {
  if (counters.length === 0) {
    return <p className="empty-note">Aucun compteur. Touchez « ＋ Compteur » pour en créer un.</p>
  }
  return (
    <ul className="tiles" aria-label="Compteurs">
      {counters.map((counter) => {
        const view = describeCounter(counter, row, dismissed, advanced(counter))
        const shown = view.outOf ? `${view.value} sur ${view.outOf}` : view.value
        const linked = counter.link !== undefined
        const counted = counter.kind === 'manual' ? undefined : grids.find((grid) => grid.id === counter.gridId)?.name
        // La grille comptée suit l'info : sur une tuile étroite, c'est elle qu'on coupe, jamais « À FAIRE maintenant ».
        const info = [view.info, counted].filter((part) => part !== undefined && part !== null).join(' · ')
        const label = `${counter.name}${linked ? ', lié' : ''} : ${shown}${info ? `, ${info}` : ''}. Modifier ou supprimer`
        return (
          <li key={counter.id} className={view.due ? 'tile due' : 'tile'}>
            <button type="button" className="tile-main" aria-label={label} onClick={() => onOpen(counter)}>
              <span className="tile-name">
                {linked && <span aria-hidden="true">🔗 </span>}
                {counter.name} ⋯
              </span>
              <span className="tile-value" aria-hidden="true">
                {view.value}
                {view.outOf && <small>/{view.outOf}</small>}
              </span>
              {info && (
                <span className="tile-info" aria-hidden="true">
                  {info}
                </span>
              )}
            </button>
            <div className="tile-adjust">
              <button type="button" aria-label={`Retirer 1 à ${counter.name}`} onClick={() => onEvent({ type: 'DECREMENT', id: counter.id })}>
                −
              </button>
              {view.adjustable && (
                <button
                  type="button"
                  className="plus"
                  aria-label={`Ajouter 1 à ${counter.name}`}
                  onClick={() => onEvent({ type: 'INCREMENT', id: counter.id })}
                >
                  ＋
                </button>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
