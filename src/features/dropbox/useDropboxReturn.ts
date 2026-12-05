import { useEffect, useRef, useState } from 'react'
import type { DropboxAuth } from './dropboxAuth'

/** `working` : l'échange du code contre des jetons est en cours ; `connected` / `failed` : terminé. */
export type DropboxReturn = 'idle' | 'working' | 'connected' | 'failed'

/** Dropbox renvoie `?code=…&state=…` (ou `?error=…&state=…` si on a refusé) : sans l'état, ce n'est pas lui. */
export function isDropboxReturn(search: string): boolean {
  const parameters = new URLSearchParams(search)
  return parameters.has('state') && (parameters.has('code') || parameters.has('error'))
}

/**
 * Au démarrage de la page, si on revient de Dropbox, finit la connexion puis retire les paramètres de
 * l'adresse : le code ne sert qu'une fois, et un rechargement ne doit pas le rejouer.
 */
export function useDropboxReturn(auth: DropboxAuth | null): DropboxReturn {
  const [status, setStatus] = useState<DropboxReturn>(() => (auth && isDropboxReturn(window.location.search) ? 'working' : 'idle'))
  // Le mode strict de React joue l'effet deux fois : le code ne doit être échangé qu'une fois.
  const started = useRef(false)

  useEffect(() => {
    if (!auth || started.current || !isDropboxReturn(window.location.search)) return
    started.current = true
    const address = window.location.href
    window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    auth.complete(address).then(
      () => setStatus('connected'),
      () => setStatus('failed'),
    )
  }, [auth])

  return status
}
