import { useRegisterSW } from 'virtual:pwa-register/react'

export interface ServiceWorkerState {
  /** Tout est en cache : l'application s'ouvrira sans réseau. */
  readonly offlineReady: boolean
  /** Une nouvelle version est prête ; elle ne s'installe que sur demande. */
  readonly needRefresh: boolean
  readonly update: () => void
  readonly dismiss: () => void
}

/** Câblage mince sur le service worker généré par vite-plugin-pwa (aucune règle ici). */
export function useServiceWorker(): ServiceWorkerState {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  return {
    offlineReady,
    needRefresh,
    update: () => void updateServiceWorker(true),
    dismiss: () => {
      setOfflineReady(false)
      setNeedRefresh(false)
    },
  }
}
