import { renderHook, waitFor } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DropboxAuth } from './dropboxAuth'
import { isDropboxReturn, useDropboxReturn } from './useDropboxReturn'

function fakeAuth(complete: DropboxAuth['complete']): DropboxAuth {
  return {
    connected: () => false,
    begin: async () => 'https://dropbox.example/authorize',
    complete,
    accessToken: async () => 'token',
    disconnect: async () => undefined,
  }
}

const strict = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>

describe('isDropboxReturn', () => {
  it.each(['?code=abc&state=xyz', '?error=access_denied&state=xyz', '?state=xyz&code=abc&autre=1'])('reconnaît %s', (search) => {
    expect(isDropboxReturn(search)).toBe(true)
  })

  it.each(['', '?code=abc', '?state=xyz', '?autre=1', '?error=access_denied'])('ignore %j (il faut le code ou l’erreur, ET l’état)', (search) => {
    expect(isDropboxReturn(search)).toBe(false)
  })
})

describe('useDropboxReturn', () => {
  afterEach(() => window.history.replaceState(null, '', '/'))

  it('ne fait rien sans retour de Dropbox ni sans Dropbox configuré', () => {
    const complete = vi.fn(async () => undefined)
    expect(renderHook(() => useDropboxReturn(fakeAuth(complete))).result.current).toBe('idle')
    window.history.replaceState(null, '', '/?code=abc&state=xyz')
    expect(renderHook(() => useDropboxReturn(null)).result.current).toBe('idle')
    expect(complete).not.toHaveBeenCalled()
    expect(window.location.search).toBe('?code=abc&state=xyz')
  })

  it('termine la connexion avec l’adresse de retour, une seule fois même en mode strict, et nettoie l’adresse', async () => {
    window.history.replaceState(null, '', '/tricot/?code=abc&state=xyz#haut')
    const complete = vi.fn(async () => undefined)
    const { result } = renderHook(() => useDropboxReturn(fakeAuth(complete)), { wrapper: strict })
    expect(result.current).toBe('working')
    await waitFor(() => expect(result.current).toBe('connected'))
    expect(complete).toHaveBeenCalledTimes(1)
    expect(complete).toHaveBeenCalledWith(expect.stringContaining('/tricot/?code=abc&state=xyz'))
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/tricot/#haut')
  })

  it.each([['une autorisation refusée', '?error=access_denied&state=xyz'], ['un code rejeté', '?code=abc&state=xyz']])(
    'dit que la connexion a échoué pour %s',
    async (_label, search) => {
      window.history.replaceState(null, '', `/${search}`)
      const complete = vi.fn(async () => {
        throw new Error('unauthorized')
      })
      const { result } = renderHook(() => useDropboxReturn(fakeAuth(complete)))
      await waitFor(() => expect(result.current).toBe('failed'))
      expect(window.location.search).toBe('')
    },
  )
})
