import { describe, expect, it, vi } from 'vitest'
import { requestPersistentStorage } from './storage'

describe('requestPersistentStorage', () => {
  it('demande la persistance et renvoie la réponse du navigateur', async () => {
    const persist = vi.fn().mockResolvedValue(true)
    expect(await requestPersistentStorage({ persist, persisted: vi.fn().mockResolvedValue(false) })).toBe(true)
    expect(persist).toHaveBeenCalledOnce()
  })

  it('ne redemande pas quand le stockage est déjà persistant', async () => {
    const persist = vi.fn()
    expect(await requestPersistentStorage({ persist, persisted: vi.fn().mockResolvedValue(true) })).toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it("renvoie false quand l'API n'existe pas", async () => {
    expect(await requestPersistentStorage(undefined)).toBe(false)
  })

  it('renvoie false quand la demande échoue', async () => {
    const persist = vi.fn().mockRejectedValue(new Error('refusé'))
    expect(await requestPersistentStorage({ persist, persisted: vi.fn().mockResolvedValue(false) })).toBe(false)
  })
})
