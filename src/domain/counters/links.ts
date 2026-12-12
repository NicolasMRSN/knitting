/**
 * Des éléments liés (compteurs entre eux, grilles tricotées sur les mêmes rangs) portent le même `link`. Un groupe d'un seul
 * n'existe pas. Fonctions pures : la liste reçue est rendue telle quelle quand rien ne change.
 */
export interface Linkable {
  readonly id: string
  readonly link?: string
}

const unlinked = <T extends Linkable>(item: T): T => {
  const copy = { ...item }
  delete (copy as { link?: string }).link
  return copy
}

/** Le groupe de `id`, lui compris, dans l'ordre de la liste (lui seul s'il n'est lié à rien). */
export function linkedWith<T extends Linkable>(items: readonly T[], id: string): readonly T[] {
  const own = items.find((item) => item.id === id)
  if (!own) return []
  return own.link === undefined ? [own] : items.filter((item) => item.link === own.link)
}

/** Retire l'étiquette des éléments restés seuls dans leur groupe. */
export function pruneLinks<T extends Linkable>(items: readonly T[]): readonly T[] {
  const sizes = new Map<string, number>()
  for (const { link } of items) if (link !== undefined) sizes.set(link, (sizes.get(link) ?? 0) + 1)
  const alone = (item: T): boolean => item.link !== undefined && sizes.get(item.link) === 1
  return items.some(alone) ? items.map((item) => (alone(item) ? unlinked(item) : item)) : items
}

/** Une étiquette que personne ne porte. */
const freshLink = (items: readonly Linkable[]): string => {
  const used = new Set(items.map((item) => item.link))
  let n = 1
  while (used.has(String(n))) n += 1
  return String(n)
}

/** Lie `other` au groupe de `id` (les deux groupes n'en font plus qu'un), ou l'en sort. */
export function linkItems<T extends Linkable>(items: readonly T[], id: string, other: string, linked: boolean): readonly T[] {
  const own = items.find((item) => item.id === id)
  const target = items.find((item) => item.id === other)
  if (!own || !target || own === target) return items
  const together = own.link !== undefined && own.link === target.link
  if (linked === together) return items
  if (!linked) return pruneLinks(items.map((item) => (item === target ? unlinked(item) : item)))
  const members = new Set([...linkedWith(items, id), ...linkedWith(items, other)])
  const link = own.link ?? target.link ?? freshLink(items)
  return items.map((item) => (members.has(item) ? { ...item, link } : item))
}
