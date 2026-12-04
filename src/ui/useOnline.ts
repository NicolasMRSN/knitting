import { useSyncExternalStore } from 'react'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/**
 * Le navigateur croit-il avoir du réseau ? Un indice, pas une garantie : sert à griser ce qui n'a
 * aucun sens hors ligne (Ravelry, Dropbox). Tout ce qui sert à tricoter ne le consulte jamais.
 */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
}
