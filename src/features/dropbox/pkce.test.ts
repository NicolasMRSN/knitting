// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { authorizeUrl, challengeFor, randomToken, readRedirect } from './pkce'

describe('PKCE', () => {
  it('calcule le défi du RFC 7636 (annexe B)', async () => {
    expect(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })

  it('tire des jetons longs, uniques et sûrs pour une adresse', () => {
    const first = randomToken()
    expect(first).toMatch(/^[A-Za-z0-9_-]{43,128}$/)
    expect(randomToken()).not.toBe(first)
  })

  it('construit l’adresse d’autorisation : code, S256, accès hors ligne, périmètres de fichiers', () => {
    const url = new URL(authorizeUrl({ appKey: 'cle-publique', redirectUri: 'https://knitting.example/dropbox', challenge: 'abc', state: 'etat' }))
    expect(url.origin + url.pathname).toBe('https://www.dropbox.com/oauth2/authorize')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'cle-publique',
      response_type: 'code',
      code_challenge: 'abc',
      code_challenge_method: 'S256',
      token_access_type: 'offline',
      redirect_uri: 'https://knitting.example/dropbox',
      state: 'etat',
      scope: 'files.content.read files.content.write files.metadata.read',
    })
  })

  describe('retour de Dropbox', () => {
    const back = (query: string) => `https://knitting.example/dropbox?${query}`

    it('rend le code quand l’état est celui qu’on attendait', () => {
      expect(readRedirect(back('code=XYZ&state=etat'), 'etat')).toEqual({ ok: true, code: 'XYZ' })
    })

    it('refuse un état différent : une demande qu’on n’a pas faite', () => {
      expect(readRedirect(back('code=XYZ&state=autre'), 'etat')).toEqual({ ok: false, reason: 'state' })
      expect(readRedirect(back('code=XYZ'), 'etat')).toEqual({ ok: false, reason: 'state' })
    })

    it('dit quand l’utilisatrice a refusé', () => {
      expect(readRedirect(back('error=access_denied&state=etat'), 'etat')).toEqual({ ok: false, reason: 'denied' })
    })

    it('refuse un retour sans code', () => {
      expect(readRedirect(back('state=etat'), 'etat')).toEqual({ ok: false, reason: 'no-code' })
    })

    it('refuse une adresse illisible', () => {
      expect(readRedirect('pas une adresse', 'etat')).toEqual({ ok: false, reason: 'no-code' })
    })
  })
})
