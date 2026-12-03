import type { FollowCounter, LoopCounter, ManualCounter, RuleCounter } from './types'

const DEFAULT_NAME = 'Compteur'

function positiveInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 1) throw new RangeError(`${label} doit être un entier ≥ 1 (reçu ${value})`)
  return value
}

function startRowOf(value: number | undefined): number {
  const startRow = value ?? 0
  if (!Number.isInteger(startRow) || startRow < 0) throw new RangeError(`startRow doit être un entier ≥ 0 (reçu ${startRow})`)
  return startRow
}

const cleanName = (name: string): string => name.trim() || DEFAULT_NAME

export function makeManualCounter(p: { id: string; name: string; startRow?: number }): ManualCounter {
  return { id: p.id, name: cleanName(p.name), kind: 'manual', startRow: startRowOf(p.startRow), value: 0 }
}

export function makeFollowCounter(p: { id: string; name: string; every: number; startRow?: number }): LoopCounter
export function makeFollowCounter(p: { id: string; name: string; every?: undefined; startRow?: number }): FollowCounter
export function makeFollowCounter(p: { id: string; name: string; every?: number | undefined; startRow?: number }): FollowCounter {
  const base = { id: p.id, name: cleanName(p.name), kind: 'follow' as const, startRow: startRowOf(p.startRow) }
  return p.every === undefined ? base : { ...base, every: positiveInt(p.every, 'every') }
}

export function makeRuleCounter(p: { id: string; name: string; every: number; times: number; startRow?: number }): RuleCounter {
  return {
    id: p.id,
    name: cleanName(p.name),
    kind: 'rule',
    startRow: startRowOf(p.startRow),
    every: positiveInt(p.every, 'every'),
    times: positiveInt(p.times, 'times'),
  }
}

/** Nombre de rangs écoulés depuis la création du compteur (jamais négatif). */
const offset = (c: { startRow: number }, row: number): number => Math.max(0, row - c.startRow)

/** Répétitions déjà faites d'une règle « tous les N rangs, K fois ». */
export function ruleDone(c: RuleCounter, row: number): number {
  return Math.min(c.times, Math.floor(offset(c, row) / c.every))
}

/** Rang du prochain déclenchement, ou `null` quand toutes les répétitions sont faites. */
export function ruleNext(c: RuleCounter, row: number): number | null {
  const done = ruleDone(c, row)
  return done >= c.times ? null : (done + 1) * c.every + c.startRow
}

/** La règle se déclenche-t-elle exactement sur ce rang ? */
export function ruleDue(c: RuleCounter, row: number): boolean {
  const rel = offset(c, row)
  return rel > 0 && rel % c.every === 0 && rel / c.every <= c.times
}

/** Position dans la boucle (1..N), 0 avant le premier rang. */
export function loopValue(c: LoopCounter, row: number): number {
  const rel = offset(c, row)
  return rel === 0 ? 0 : ((rel - 1) % c.every) + 1
}

/** Numéro de répétition de la boucle (1 au départ). */
export function loopRepeat(c: LoopCounter, row: number): number {
  const rel = offset(c, row)
  return rel === 0 ? 1 : Math.floor((rel - 1) / c.every) + 1
}

/** Valeur affichée d'un compteur « lié au rang » : position dans la boucle si elle existe, sinon rangs écoulés. */
export function followValue(c: FollowCounter, row: number): number {
  return c.every === undefined ? offset(c, row) : loopValue({ ...c, every: c.every }, row)
}
