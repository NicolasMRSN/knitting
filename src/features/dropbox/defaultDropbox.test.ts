import { beforeEach, describe, expect, it } from 'vitest'
import { createDefaultDropbox } from './defaultDropbox'

describe('createDefaultDropbox', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it.each([null, ''])('ne propose pas Dropbox sans clé (%j)', (key) => {
    expect(createDefaultDropbox(key)).toBeNull()
  })

  it('prépare une autorisation qui revient sur la page d’accueil de l’application', async () => {
    const dropbox = createDefaultDropbox('cle-publique')
    expect(dropbox).not.toBeNull()
    const address = new URL((await dropbox?.auth.begin()) ?? '')
    expect(address.searchParams.get('client_id')).toBe('cle-publique')
    expect(address.searchParams.get('redirect_uri')).toBe(`${window.location.origin}/`)
    expect(address.searchParams.get('code_challenge_method')).toBe('S256')
  })

  it('n’est pas connecté tant qu’aucun jeton n’est gardé, et garde l’état d’autorisation hors du stockage durable', async () => {
    const dropbox = createDefaultDropbox('cle-publique')
    expect(dropbox?.auth.connected()).toBe(false)
    await dropbox?.auth.begin()
    expect(sessionStorage.length).toBe(1)
    expect(localStorage.length).toBe(0)
  })

  it('refuse d’utiliser le fournisseur sans connexion, comme une connexion expirée', async () => {
    const dropbox = createDefaultDropbox('cle-publique')
    await expect(dropbox?.provider.list()).rejects.toMatchObject({ failure: 'unauthorized' })
  })
})
