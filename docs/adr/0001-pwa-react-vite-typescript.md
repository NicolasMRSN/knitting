# ADR-0001 : PWA en React + Vite + TypeScript

**Date** : 2026-12-03
**Status** : proposed
**Deciders** : Nicolas M.

## Context

L'application est un compagnon de tricot open-source (suivi de rang, compteurs, lecture de grilles PDF, rappels). Elle s'utilise téléphone/tablette en main, souvent hors ligne, parfois pendant des jours entre deux sessions. La spec demande explicitement une PWA. L'écosystème de référence (knitCompanion) est natif iOS, mais l'objectif ici est une base libre, installable sur n'importe quel appareil.

## Decision

PWA construite avec **Vite + React 19 + TypeScript strict**, installable (manifest + service worker via `vite-plugin-pwa`), **mobile-first**, avec un mode hors ligne complet pour tout ce qui ne dépend pas de Ravelry.

## Alternatives Considered

### Alternative 1 : SvelteKit / Solid
- **Pros** : bundle plus léger, réactivité fine.
- **Cons** : écosystème PDF/annotation et composants accessibles moins fourni ; moins d'agents/rules/skills réutilisables dans `.claude/`.
- **Why not** : le gain de taille ne compense pas la perte d'outillage.

### Alternative 2 : Next.js
- **Pros** : routage et SSR clés en main.
- **Cons** : SSR inutile pour une app locale hors ligne ; complexité de cache du service worker.
- **Why not** : l'app est 100 % client, un SPA Vite suffit.

### Alternative 3 : App native (Swift / React Native)
- **Pros** : iCloud natif, notifications push fiables sur iOS.
- **Cons** : exclut Android/desktop, distribution via stores, barrière à la contribution.
- **Why not** : la spec demande une PWA open-source.

## Consequences

### Positive
- Une seule base de code, installable partout, contribuable facilement.
- Mise à jour instantanée, pas de store.

### Negative
- Limites des PWA sur iOS (stockage purgeable, notifications limitées, pas d'iCloud direct : voir ADR-0005).

### Risks
- Purge du stockage Safari après inactivité → demander `navigator.storage.persist()` et proposer l'export (ADR-0002, ADR-0005).
