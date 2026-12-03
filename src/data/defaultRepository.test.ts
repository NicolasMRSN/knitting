import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDefaultDocumentRepository, createDefaultRepository } from './defaultRepository'
import { DexieDocumentRepository } from './dexieDocumentRepository'
import { DexieProjectRepository } from './dexieProjectRepository'
import { MemoryDocumentRepository } from './memoryDocumentRepository'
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

  it('applique la même règle aux PDF des patrons', () => {
    vi.stubGlobal('indexedDB', undefined)
    expect(createDefaultDocumentRepository()).toBeInstanceOf(MemoryDocumentRepository)
    vi.stubGlobal('indexedDB', {})
    expect(createDefaultDocumentRepository()).toBeInstanceOf(DexieDocumentRepository)
  })
})
