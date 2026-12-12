/** Un compteur créé à la main : un nom + « quand il monte » (ADR-0006). Toutes les structures sont immuables. */
interface BaseCounter {
  readonly id: string
  readonly name: string
  /**
   * Rang de création : un compteur créé en cours de tricot compte à partir de là. « − », un rang tricoté sur une autre grille
   * ou un compteur lié le décalent : il peut alors être supérieur au rang (compteur à 0) ou inférieur à 0.
   */
  readonly startRow: number
  /** Compteurs liés entre eux : quand l'un avance ou recule, les autres aussi (ADR-0013). */
  readonly link?: string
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
  /** Ne compte que les rangs tricotés sur cette grille ; absent : tous les rangs du projet. */
  readonly gridId?: string
}

/** Rappel tous les `every` rangs, `times` fois (mise en forme, « en même temps »). */
export interface RuleCounter extends BaseCounter {
  readonly kind: 'rule'
  readonly every: number
  readonly times: number
  /** Ne compte que les rangs tricotés sur cette grille ; absent : tous les rangs du projet. */
  readonly gridId?: string
}

/** Compteur lié au rang avec une boucle de `every` rangs. */
export type LoopCounter = FollowCounter & { readonly every: number }

export type Counter = ManualCounter | FollowCounter | RuleCounter

/** Ce qu'un rang a fait, pour pouvoir le défaire exactement. */
export interface RowTrail {
  /** Les grilles tricotées. */
  readonly grids: readonly string[]
  /** Les compteurs entraînés par un lien. */
  readonly pushed: readonly string[]
  /** Les compteurs restés sur place : attachés à une grille que ce rang ne touchait pas. */
  readonly held: readonly string[]
}

/** Un rang qu'on vient de défaire : « Rang suivant » le refait à l'identique si l'on tricote toujours les mêmes grilles. */
export interface UndoneRow extends RowTrail {
  /** Les grilles affichées au moment de « − ». */
  readonly shown: readonly string[]
}

/** Un « + » (1) ou un « − » (−1) sur des compteurs liés : seuls ceux qui ont bougé, pour que le geste inverse les défasse. */
export interface LinkedTap {
  readonly step: 1 | -1
  readonly moved: readonly string[]
}

/** Le « program counter » du patron : rang, colonne marquée (persistante d'un rang à l'autre) et compteurs. */
export interface TrackerState {
  readonly row: number
  readonly stitch: number
  /** Place du curseur dans sa colonne : 0 au bord gauche, 1 au bord droit ; absent : au milieu. */
  readonly stitchOffset?: number
  /** Dernier rang du patron ; absent : patron sans fin connue (le rang se compte sans limite). */
  readonly totalRows?: number
  readonly totalStitches: number
  readonly counters: readonly Counter[]
  /** Journal des rangs tricotés sur des grilles ou avec des compteurs liés, par rang de départ (le rang 4 → 5 est en `4`). */
  readonly trail?: Readonly<Record<string, RowTrail>>
  /** Les rangs défaits, par rang de départ. Oubliés dès que les compteurs ou leurs liens changent. */
  readonly redo?: Readonly<Record<string, UndoneRow>>
  /** Les derniers gestes sur des compteurs liés, le plus récent à la fin. */
  readonly taps?: readonly LinkedTap[]
}

export type TrackerEvent =
  /** `grids` : les grilles sur lesquelles se tricote ce rang (la grille suivie et celles liées). */
  | { readonly type: 'NEXT_ROW'; readonly grids?: readonly string[] }
  /** `grids` : les grilles affichées. `stuck` : celles qui n'ont aucun rang à défaire (elles sont encore au rang 1). */
  | { readonly type: 'PREV_ROW'; readonly grids?: readonly string[]; readonly stuck?: readonly string[] }
  | { readonly type: 'SET_COLUMN'; readonly stitch: number; readonly offset?: number }
  | { readonly type: 'INCREMENT'; readonly id: string }
  | { readonly type: 'DECREMENT'; readonly id: string }
  | { readonly type: 'RESET'; readonly id: string }
  | { readonly type: 'ADD_COUNTER'; readonly counter: Counter }
  | { readonly type: 'RENAME_COUNTER'; readonly id: string; readonly name: string }
  | { readonly type: 'REMOVE_COUNTER'; readonly id: string }
  | { readonly type: 'LINK_COUNTERS'; readonly id: string; readonly other: string; readonly linked: boolean }
  | { readonly type: 'SET_COUNTER_GRID'; readonly id: string; readonly gridId: string | null }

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
  /** Après un rang suivant ou précédent : les grilles dont la place avance ou recule. */
  readonly grids?: readonly string[]
}
