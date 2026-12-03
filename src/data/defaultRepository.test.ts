import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDefaultRepository } from './defaultRepository'
import { DexieProjectRepository } from './dexieProjectRepository'
import { MemoryProjectRepository } from './memoryProjectRepository'

describe('createDefaultRepository', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("retombe sur la mémoire quand IndexedDB n'existe pas", () => {
    vi.stubGlobal('indexedDB', undefined)
    expect(createDefaultRepository()).toBeInstanceOf(MemoryProjectRepository)
  })

  it('utilise Dexie quand IndexedDB existe', () => {
    vi.stubGlobal('indexedDB', {})
    expect(createDefaultRepository()).toBeInstanceOf(DexieProjectRepository)
  })
})
