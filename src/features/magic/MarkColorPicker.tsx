import { useState, type FormEvent } from 'react'
import { customMarkColors, MARK_COLOR_NAMES, MARK_COLORS, parseMarkColor, type GridMarks } from '../../domain/pagegrid'

interface MarkColorPickerProps {
  /** La couleur qui sert, « #rrggbb ». */
  readonly color: string
  /** Les cases de la grille : leurs couleurs hors palette sont reproposées. */
  readonly marks: GridMarks | undefined
  readonly onColor: (color: string) => void
}

/** Le nuancier du téléphone et le code à saisir : on ne change de couleur qu'en validant. */
function CustomColorForm({ initial, onUse }: { initial: string; onUse: (color: string) => void }) {
  const [code, setCode] = useState(initial)
  /** La dernière couleur lisible : ce que montre le nuancier pendant qu'on écrit. */
  const [picked, setPicked] = useState(initial)
  const [refused, setRefused] = useState(false)

  const write = (value: string) => {
    setCode(value)
    const parsed = parseMarkColor(value)
    if (parsed === null) return
    setPicked(parsed)
    setRefused(false)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const parsed = parseMarkColor(code)
    if (parsed === null) setRefused(true)
    else onUse(parsed)
  }

  return (
    <form className="magic-custom" onSubmit={handleSubmit}>
      <label>
        Nuancier
        <input type="color" value={picked} onChange={(event) => write(event.target.value)} />
      </label>
      <label>
        Code couleur
        <input type="text" value={code} maxLength={7} autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(event) => write(event.target.value)} />
      </label>
      {refused && (
        <p role="alert" className="magic-code-error">
          Code attendu : # suivi de 6 caractères (0–9, a–f).
        </p>
      )}
      <button type="submit" className="primary">
        Utiliser cette couleur
      </button>
    </form>
  )
}

/** Les couleurs des cases : la palette, celles au choix déjà posées, et « ＋ » pour n'importe quelle autre. */
export function MarkColorPicker({ color, marks, onColor }: MarkColorPickerProps) {
  const [open, setOpen] = useState(false)
  const choose = (next: string) => {
    setOpen(false)
    onColor(next)
  }
  return (
    <>
      <div role="group" aria-label="Couleurs" className="magic-swatches">
        {[...MARK_COLORS, ...customMarkColors(marks, color)].map((entry) => (
          <button
            key={entry}
            type="button"
            className="magic-swatch"
            style={{ background: entry }}
            aria-label={`Couleur ${MARK_COLOR_NAMES[entry] ?? entry}`}
            aria-pressed={entry === color}
            onClick={() => choose(entry)}
          />
        ))}
        <button type="button" className="magic-swatch magic-swatch-more" aria-label="Autre couleur" aria-expanded={open} onClick={() => setOpen(!open)} />
      </div>
      {open && <CustomColorForm initial={color} onUse={choose} />}
    </>
  )
}
