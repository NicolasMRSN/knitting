import type { Counter } from '../../domain/counters'

/** Une grille dont un compteur peut compter les rangs. */
export interface CountedGrid {
  readonly id: string
  readonly name: string
}

interface LinkChecksProps {
  readonly others: readonly Counter[]
  readonly checked: (other: Counter) => boolean
  readonly onToggle: (other: Counter, linked: boolean) => void
}

/** Les compteurs qui avancent en même temps : le lien vaut dans les deux sens. */
export function LinkChecks({ others, checked, onToggle }: LinkChecksProps) {
  if (others.length === 0) return null
  const title = 'Avance en même temps que'
  return (
    <>
      <h3 className="sheet-label">{title}</h3>
      <div role="group" aria-label={title}>
        {others.map((other) => (
          <label key={other.id} className="sheet-check">
            <input type="checkbox" checked={checked(other)} onChange={(event) => onToggle(other, event.target.checked)} />
            {other.name}
          </label>
        ))}
      </div>
      <p className="sheet-info">Dans les deux sens : quand l’un monte ou descend, les autres aussi, d’un seul cran.</p>
    </>
  )
}

interface GridSourceProps {
  readonly grids: readonly CountedGrid[]
  /** `''` : tous les rangs du projet. */
  readonly value: string
  readonly onChange: (gridId: string) => void
}

export function GridSource({ grids, value, onChange }: GridSourceProps) {
  if (grids.length === 0) return null
  return (
    <label>
      Compte les rangs de
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Tout le projet</option>
        {grids.map((grid) => (
          <option key={grid.id} value={grid.id}>
            {grid.name}
          </option>
        ))}
      </select>
    </label>
  )
}
