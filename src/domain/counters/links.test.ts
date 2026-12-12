import { describe, expect, it } from 'vitest'
import { linkedWith, linkItems, pruneLinks, type Linkable } from './links'

const items: readonly Linkable[] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
const ids = (list: readonly Linkable[]) => list.map((item) => item.id)
const groupOf = (list: readonly Linkable[], id: string) => ids(linkedWith(list, id))

describe('liens entre compteurs, ou entre grilles', () => {
  it('lie deux éléments : chacun retrouve l’autre', () => {
    const linked = linkItems(items, 'a', 'b', true)
    expect(groupOf(linked, 'a')).toEqual(['a', 'b'])
    expect(groupOf(linked, 'b')).toEqual(['a', 'b'])
    expect(groupOf(linked, 'c')).toEqual(['c'])
  })

  it('rejoindre un élément déjà lié rejoint tout son groupe, et deux groupes n’en font qu’un', () => {
    const two = linkItems(linkItems(items, 'a', 'b', true), 'c', 'd', true)
    const all = linkItems(two, 'a', 'c', true)
    expect(groupOf(all, 'd')).toEqual(['a', 'b', 'c', 'd'])
  })

  it('délier un élément le sort du groupe ; un groupe d’un seul n’en est plus un', () => {
    const three = linkItems(linkItems(items, 'a', 'b', true), 'a', 'c', true)
    const without = linkItems(three, 'a', 'c', false)
    expect(groupOf(without, 'a')).toEqual(['a', 'b'])
    expect(groupOf(without, 'c')).toEqual(['c'])
    expect(linkItems(without, 'a', 'b', false).every((item) => item.link === undefined)).toBe(true)
  })

  it('un nouveau groupe ne retombe jamais dans un groupe qui existe encore', () => {
    const three = linkItems(linkItems(items, 'a', 'b', true), 'a', 'c', true)
    const rest = linkItems(three, 'b', 'a', false)
    const anew = linkItems(rest, 'a', 'd', true)
    expect(groupOf(anew, 'a')).toEqual(['a', 'd'])
    expect(groupOf(anew, 'b')).toEqual(['b', 'c'])
  })

  it('rend la même liste quand rien ne change', () => {
    const linked = linkItems(items, 'a', 'b', true)
    expect(linkItems(linked, 'a', 'b', true)).toBe(linked)
    expect(linkItems(items, 'a', 'b', false)).toBe(items)
    expect(linkItems(items, 'a', 'a', true)).toBe(items)
    expect(linkItems(items, 'a', 'zz', true)).toBe(items)
    expect(linkedWith(items, 'zz')).toEqual([])
    expect(pruneLinks(items)).toBe(items)
  })
})
