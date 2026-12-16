import { MARKER_OPACITY } from '../../domain/charts'

interface OpacityFieldProps {
  /** Le marqueur réglé, tel qu'on le nomme dans la phrase : « violet », « « Jetés » ». */
  readonly name: string
  /** En pourcentage. */
  readonly value: number
  readonly onChange: (value: number) => void
}

/** Opacité d'un marqueur magique : des boutons et un curseur (jamais un geste seul). */
export function OpacityField({ name, value, onChange }: OpacityFieldProps) {
  const { min, max, step } = MARKER_OPACITY
  const change = (next: number) => onChange(Math.min(max, Math.max(min, next)))
  const label = `Opacité du marqueur ${name}`
  return (
    <div className="magic-opacity">
      <p>{`${label} : ${value} %`}</p>
      <button type="button" aria-label="Moins opaque" disabled={value <= min} onClick={() => change(value - step)}>
        −
      </button>
      <input type="range" aria-label={label} aria-valuetext={`${value} %`} min={min} max={max} step={step} value={value} onChange={(event) => change(Number(event.target.value))} />
      <button type="button" aria-label="Plus opaque" disabled={value >= max} onClick={() => change(value + step)}>
        ＋
      </button>
    </div>
  )
}
