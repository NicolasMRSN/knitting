/** Un compteur créé à la main : un nom + « quand il monte » (ADR-0006). Toutes les structures sont immuables. */
interface BaseCounter {
  readonly id: string
  readonly name: string
  /** Rang de création : un compteur créé en cours de tricot compte à partir de là. */
  readonly startRow: number
}

/** +1 / −1 au tap. */
export interface ManualCounter extends BaseCounter {
  readonly kind: 'manual'
  readonly value: number
}

/** Avance avec « Rang suivant » ; en boucle de `every` rangs si renseigné (motif + compte des répétitions). */
export interface FollowCounter extends BaseCounter {
  readonly kind: 'follow'
  readonly every?: number
}

/** Rappel tous les `every` rangs, `times` fois (mise en forme, « en même temps »). */
export interface RuleCounter extends BaseCounter {
  readonly kind: 'rule'
  readonly every: number
  readonly times: number
}

/** Compteur lié au rang avec une boucle de `every` rangs. */
export type LoopCounter = FollowCounter & { readonly every: number }

export type Counter = ManualCounter | FollowCounter | RuleCounter

/** Le « program counter » du patron : rang, colonne marquée (persistante d'un rang à l'autre) et compteurs. */
export interface TrackerState {
  readonly row: number
  readonly stitch: number
  /** Dernier rang du patron ; absent : patron sans fin connue (le rang se compte sans limite). */
  readonly totalRows?: number
  readonly totalStitches: number
  readonly counters: readonly Counter[]
}

export type TrackerEvent =
  | { readonly type: 'NEXT_ROW' }
  | { readonly type: 'PREV_ROW' }
  | { readonly type: 'SET_COLUMN'; readonly stitch: number }
  | { readonly type: 'INCREMENT'; readonly id: string }
  | { readonly type: 'DECREMENT'; readonly id: string }
  | { readonly type: 'RESET'; readonly id: string }
  | { readonly type: 'ADD_COUNTER'; readonly counter: Counter }
  | { readonly type: 'RENAME_COUNTER'; readonly id: string; readonly name: string }
  | { readonly type: 'REMOVE_COUNTER'; readonly id: string }

/** Un rappel déclenché en arrivant sur un rang (« Diminuer — 2 sur 5 »). */
export interface TriggeredReminder {
  readonly counterId: string
  readonly name: string
  readonly row: number
  readonly occurrence: number
  readonly of: number
}

export interface ReduceResult {
  readonly state: TrackerState
  readonly triggered: readonly TriggeredReminder[]
}
