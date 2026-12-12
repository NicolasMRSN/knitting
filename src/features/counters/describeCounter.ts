import {
  followValue,
  loopRepeat,
  ruleDone,
  ruleDue,
  ruleNext,
  type Counter,
} from '../../domain/counters'

/** Ce que la tuile d'un compteur affiche, calculé depuis le rang : aucune règle de tricot ici. */
export interface CounterDescription {
  /** Valeur en grand. */
  readonly value: string
  /** « /8 » : le total à côté de la valeur, quand il existe. */
  readonly outOf?: string
  /** Petite ligne sous le nom ; `null` pour un compteur manuel. */
  readonly info: string | null
  /** Règle qui tombe sur ce rang et pas encore acquittée. */
  readonly due: boolean
  /** Seuls les compteurs manuels ont ＋ ; tous ont − (on se trompe parfois). */
  readonly adjustable: boolean
  /** Phrase de la fiche : « Rappel tous les 6 rangs, 5 fois ». */
  readonly summary: string
}

export interface Reminder {
  readonly id: string
  readonly name: string
  readonly occurrence: number
  readonly of: number
}

export const reminderKey = (counterId: string, row: number): string => `${counterId}:${row}`

/** La phrase de la fiche d'un compteur, indépendante du rang. */
export function counterSummary(counter: Counter): string {
  switch (counter.kind) {
    case 'manual':
      return 'Compteur manuel'
    case 'follow':
      return counter.every === undefined ? 'Suit le rang' : `Suit le rang, boucle de ${counter.every}`
    case 'rule':
      return `Rappel tous les ${counter.every} rangs, ${counter.times} fois`
  }
}

export function describeCounter(counter: Counter, row: number, dismissed: ReadonlySet<string> = new Set(), advanced = true): CounterDescription {
  switch (counter.kind) {
    case 'manual':
      return { value: String(counter.value), info: null, due: false, adjustable: true, summary: counterSummary(counter) }
    case 'follow': {
      const value = String(followValue(counter, row))
      if (counter.every === undefined) {
        return { value, info: '⛓ lié au rang', due: false, adjustable: false, summary: counterSummary(counter) }
      }
      return {
        value,
        outOf: String(counter.every),
        info: `↻ rép. ${loopRepeat({ ...counter, every: counter.every }, row)}`,
        due: false,
        adjustable: false,
        summary: counterSummary(counter),
      }
    }
    case 'rule': {
      const next = ruleNext(counter, row)
      const due = advanced && ruleDue(counter, row) && !dismissed.has(reminderKey(counter.id, row))
      const info = due ? 'À FAIRE maintenant' : next === null ? '✓ terminé' : `→ rang ${next} (dans ${next - row})`
      return {
        value: String(ruleDone(counter, row)),
        outOf: String(counter.times),
        info,
        due,
        adjustable: false,
        summary: counterSummary(counter),
      }
    }
  }
}

/**
 * Règles qui se déclenchent sur ce rang et que l'utilisateur n'a pas encore acquittées.
 * `advanced` écarte les compteurs que ce rang n'a pas fait avancer (tricoté sur une autre grille).
 */
export function dueReminders(
  counters: readonly Counter[],
  row: number,
  dismissed: ReadonlySet<string> = new Set(),
  advanced: (counter: Counter) => boolean = () => true,
): Reminder[] {
  return counters.flatMap((counter) =>
    counter.kind === 'rule' && ruleDue(counter, row) && advanced(counter) && !dismissed.has(reminderKey(counter.id, row))
      ? [{ id: counter.id, name: counter.name, occurrence: ruleDone(counter, row), of: counter.times }]
      : [],
  )
}
