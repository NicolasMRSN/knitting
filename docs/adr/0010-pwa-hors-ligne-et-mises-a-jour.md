# ADR-0010 : PWA hors ligne, mises à jour sur demande

**Date** : 2026-12-03
**Status** : accepted
**Deciders** : Nicolas

## Context

L'application sert les mains occupées, souvent sans réseau (CLAUDE.md règle 3). Il faut qu'elle s'installe sur l'écran d'accueil, s'ouvre sans connexion et ne perde jamais le suivi en cours. Une mise à jour qui recharge la page en plein rang serait déroutante.

## Decision

`vite-plugin-pwa` en mode `generateSW` (Workbox) avec `registerType: 'prompt'` : tout le bundle et les icônes sont précachés ; une nouvelle version est annoncée (« Mettre à jour » / « Plus tard ») et ne s'installe que sur demande. Les écritures IndexedDB (ADR-0002) restent indépendantes du cache : le service worker ne stocke que du code, jamais l'état.

## Alternatives Considered

### `registerType: 'autoUpdate'`
- **Pros** : aucune UI, toujours à jour.
- **Cons** : rechargement par surprise pendant le tricot.
- **Why not** : l'état est enregistré à chaque tap, mais l'utilisateur doit garder la main.

### Service worker écrit à la main
- **Pros** : contrôle total.
- **Cons** : stratégie de cache et nettoyage des anciennes versions à maintenir.
- **Why not** : Workbox le fait déjà, de façon éprouvée.

## Consequences

### Positive
- Ouverture et rechargement sans réseau vérifiés (serveur arrêté, rang conservé).
- Installable (manifeste, icônes « any » et « maskable », icône iOS).

### Negative
- Une bannière de plus à tester ; le hook `useServiceWorker` dépend d'un module virtuel et est exclu de la couverture (câblage mince, `PwaStatus` est testé).

### Risks
- Safari/iOS peut purger le cache et IndexedDB d'une PWA peu utilisée : `navigator.storage.persist()` est demandé et l'export JSON reste la vraie protection (ADR-0005).
- PDF et Ravelry (à venir) devront choisir leur propre stratégie de cache : les PDF sont des données utilisateur, à stocker dans IndexedDB et non dans le cache du service worker.
