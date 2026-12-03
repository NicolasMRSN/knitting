import type { ServiceWorkerState } from './useServiceWorker'

/**
 * Informe sans jamais interrompre le tricot : « prêt hors ligne » une fois, et « mise à jour » sur
 * demande seulement (l'état est enregistré à chaque tap, mais on ne recharge pas par surprise).
 */
export function PwaStatus({ offlineReady, needRefresh, update, dismiss }: ServiceWorkerState) {
  if (!offlineReady && !needRefresh) return null
  return (
    <div className="pwa-status" role="status">
      <p>
        {needRefresh
          ? 'Une nouvelle version est disponible.'
          : "L'application est prête : elle fonctionne maintenant sans connexion."}
      </p>
      <div className="pwa-actions">
        {needRefresh && (
          <button type="button" className="primary" onClick={update}>
            Mettre à jour
          </button>
        )}
        <button type="button" onClick={dismiss}>
          {needRefresh ? 'Plus tard' : 'Fermer'}
        </button>
      </div>
    </div>
  )
}
