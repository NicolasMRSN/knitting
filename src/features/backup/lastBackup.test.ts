import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readLastBackup, recordBackup } from './lastBackup'

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

describe('lastBackup', () => {
  beforeEach(() => localStorage.clear())

  it('ne connaît rien tant qu’aucune sauvegarde n’a été faite', () => {
    expect(readLastBackup(fakeStorage())).toBeNull()
  })

  it('relit la date enregistrée', () => {
    const storage = fakeStorage()
    recordBackup(1234, storage)
    expect(readLastBackup(storage)).toBe(1234)
  })

  it.each(['', 'hier', '-5', 'NaN', '1e999', '12.5'])('ignore une valeur illisible (%j)', (value) => {
    expect(readLastBackup(fakeStorage({ 'knitting.lastBackup': value }))).toBeNull()
  })

  it('utilise le stockage du navigateur par défaut', () => {
    recordBackup(99)
    expect(readLastBackup()).toBe(99)
  })

  it('ne casse pas quand le stockage refuse l’écriture (mode privé, quota)', () => {
    const storage = {
      getItem: () => null,
      setItem: vi.fn(() => {
        throw new Error('QuotaExceededError')
      }),
    }
    expect(() => recordBackup(1, storage)).not.toThrow()
  })

  it('ne casse pas quand le stockage refuse la lecture', () => {
    const storage = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => undefined,
    }
    expect(readLastBackup(storage)).toBeNull()
  })
})
