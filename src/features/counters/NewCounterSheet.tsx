import { useState, type FormEvent } from 'react'
import { makeFollowCounter, makeManualCounter, makeRuleCounter, type Counter } from '../../domain/counters'
import { Sheet } from '../../ui/Sheet'

type Kind = Counter['kind']

const MAX_COUNT = 999
const KINDS: readonly { readonly kind: Kind; readonly label: string; readonly hint: string }[] = [
  { kind: 'manual', label: "Quand j'appuie", hint: 'Compteur manuel : + et −' },
  { kind: 'follow', label: 'Avec chaque rang', hint: 'Lié à « Rang suivant », en boucle si besoin' },
  { kind: 'rule', label: 'Tous les N rangs', hint: 'Rappel « en même temps » / mise en forme' },
]
const RANGE_ERROR = `Entrez un nombre entier entre 1 et ${MAX_COUNT}.`

/** Un entier de 1 à 999, ou `null` quand la saisie ne convient pas. */
function parseCount(text: string): number | null {
  const value = Number(text)
  return text.trim() !== '' && Number.isInteger(value) && value >= 1 && value <= MAX_COUNT ? value : null
}

interface NewCounterSheetProps {
  /** Le compteur compte à partir de ce rang. */
  readonly currentRow: number
  readonly onCreate: (counter: Counter) => void
  readonly onClose: () => void
}

/** Un nom + « quand il monte » : rien à paramétrer depuis le patron (CLAUDE.md règle 8). */
export function NewCounterSheet({ currentRow, onCreate, onClose }: NewCounterSheetProps) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<Kind>('manual')
  const [every, setEvery] = useState('4')
  const [times, setTimes] = useState('10')
  const [loop, setLoop] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const base = { id: crypto.randomUUID(), name, startRow: currentRow }
    if (kind === 'manual') return onCreate(makeManualCounter(base))
    if (kind === 'follow') {
      if (loop.trim() === '') return onCreate(makeFollowCounter(base))
      const loopLength = parseCount(loop)
      if (loopLength === null) return setError(RANGE_ERROR)
      return onCreate(makeFollowCounter({ ...base, every: loopLength }))
    }
    const interval = parseCount(every)
    const repeats = parseCount(times)
    if (interval === null || repeats === null) return setError(RANGE_ERROR)
    onCreate(makeRuleCounter({ ...base, every: interval, times: repeats }))
  }

  return (
    <Sheet title="Nouveau compteur" onClose={onClose}>
      <form onSubmit={handleSubmit} className="sheet-form" noValidate>
        <label>
          Nom
          <input type="text" value={name} maxLength={40} autoComplete="off" placeholder="ex. Diminuer des 2 côtés" onChange={(event) => setName(event.target.value)} />
        </label>
        <fieldset className="kinds">
          <legend>Quand monte-t-il ?</legend>
          {KINDS.map((option) => (
            <label key={option.kind} className={kind === option.kind ? 'kind on' : 'kind'}>
              <input type="radio" name="kind" checked={kind === option.kind} onChange={() => setKind(option.kind)} />
              <span>
                {option.label}
                <small>{option.hint}</small>
              </span>
            </label>
          ))}
        </fieldset>
        {kind === 'follow' && (
          <label>
            Boucle de (rangs, optionnel)
            <input type="number" inputMode="numeric" min={1} max={MAX_COUNT} value={loop} onChange={(event) => setLoop(event.target.value)} />
          </label>
        )}
        {kind === 'rule' && (
          <div className="two">
            <label>
              Tous les (rangs)
              <input type="number" inputMode="numeric" min={1} max={MAX_COUNT} value={every} onChange={(event) => setEvery(event.target.value)} />
            </label>
            <label>
              Combien de fois
              <input type="number" inputMode="numeric" min={1} max={MAX_COUNT} value={times} onChange={(event) => setTimes(event.target.value)} />
            </label>
          </div>
        )}
        {error && (
          <p role="alert" className="sheet-error">
            {error}
          </p>
        )}
        <div className="sheet-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="primary">
            Ajouter
          </button>
        </div>
      </form>
    </Sheet>
  )
}
