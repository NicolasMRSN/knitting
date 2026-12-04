/**
 * Une source de patrons (Ravelry, plus tard Dropbox ou un import local) : ce que l'application
 * attend d'elle, sans rien savoir de son API (ADR-0004). Aucun accès réseau ici, seulement les types.
 */

export interface PatternSummary {
  readonly id: number
  readonly name: string
  readonly designer: string | null
  /** Vignette, en https seulement. */
  readonly photoUrl: string | null
  readonly free: boolean
  /** La page du patron chez la source : c'est là qu'on l'achète ou le télécharge. */
  readonly url: string
}

export interface PatternDetails extends PatternSummary {
  readonly craft: string | null
  readonly yarnWeight: string | null
  /** 0 (très facile) à 5 (difficile), `null` quand personne ne l'a évalué. */
  readonly difficulty: number | null
  readonly gauge: string | null
  readonly needles: readonly string[]
}

export interface PatternQuery {
  readonly query: string
  readonly page?: number
  readonly pageSize?: number
  readonly sort?: PatternSort
}

export type PatternSort = 'best' | 'recently-popular' | 'popularity' | 'newest' | 'name' | 'rating'

export interface PatternPage {
  readonly patterns: readonly PatternSummary[]
  readonly page: number
  readonly pageCount: number
  readonly total: number
}

export interface PatternSource {
  search(query: PatternQuery): Promise<PatternPage>
  get(id: number): Promise<PatternDetails>
}

/** Pourquoi une source n'a pas répondu : de quoi choisir le message à montrer, sans détail technique. */
export type PatternSourceFailure = 'offline' | 'not-found' | 'rate-limited' | 'unavailable' | 'invalid-response'

export class PatternSourceError extends Error {
  readonly failure: PatternSourceFailure

  constructor(failure: PatternSourceFailure) {
    super(failure)
    this.name = 'PatternSourceError'
    this.failure = failure
  }
}
