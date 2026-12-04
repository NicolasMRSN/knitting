# ADR-0004 : Ravelry via un proxy serveur léger (jamais d'identifiants dans le navigateur)

**Date** : 2026-12-03
**Status** : proposed
**Deciders** : Nicolas M.

## Context

La spec veut une connexion à Ravelry pour récupérer des patrons. Les identifiants fournis sont une **clé Basic Auth « read-only »** (`read-…`). Constats vérifiés :

- Le dépôt [walkerkq/ravelRy](https://github.com/walkerkq/ravelRy) est un **package R**, pas une librairie JS : il ne peut pas être importé. Il sert de **référence d'API** : `GET https://api.ravelry.com/patterns/search.json`, `patterns.json?ids=1+2+3` (les `+` ne doivent pas être encodés), `pattern_categories/list.json`, plus designers, groupes, boutiques, laines. Auth = HTTP Basic, réponse JSON, `User-Agent` explicite.
- Un bundle front est lisible par tous : mettre la clé dans le navigateur la divulgue.
- Une clé Basic read-only donne accès aux **données publiques** (recherche, fiches patrons). La **bibliothèque personnelle / PDF achetés** exige OAuth 2 (flux utilisateur), pas la clé read-only.

## Decision

1. Un **proxy minimal** (fonction serverless / Cloudflare Worker, voir `server/`) porte les identifiants (`RAVELRY_USERNAME`, `RAVELRY_PASSWORD`, variables d'environnement serveur) et expose une API restreinte à la PWA : `/api/ravelry/patterns/search`, `/api/ravelry/patterns/:id`.
2. Un **client TypeScript** (`src/features/ravelry/`) réimplémente les endpoints utiles en s'inspirant de ravelRy, derrière une interface `PatternSource` (idem pour Dropbox et import local) pour pouvoir changer de source.
3. Liste blanche des chemins, cache court, limitation de débit, `User-Agent` dédié.
4. **MVP** : recherche + fiche patron publiques + lien vers l'achat/téléchargement sur Ravelry ; l'utilisateur importe son PDF (ADR-0003). **Plus tard** : OAuth 2 pour la bibliothèque personnelle, en demandant l'accord de Ravelry.
5. Les identifiants vivent dans `.env.local` (ignoré par git) ; seul `.env.example` est versionné.

## Alternatives Considered

### Alternative 1 : Appeler Ravelry directement depuis le navigateur
- **Why not** : fuite de la clé ; CORS non garanti.

### Alternative 2 : Utiliser le package R via un service
- **Why not** : runtime R inutile pour 3-4 appels HTTP ; maintenance disproportionnée.

### Alternative 3 : OAuth 2 dès le MVP
- **Pros** : accès aux PDF achetés.
- **Cons** : enregistrement d'app, redirections, stockage de jetons.
- **Why not** : complexité hors MVP, mais prévu derrière la même interface.

## Consequences

### Positive
- Aucun secret côté client ; surface d'API contrôlée.

### Negative
- Un composant serveur à héberger, même minimal.

### Risks
- Conditions d'utilisation de l'API Ravelry et téléchargement de PDF achetés : à vérifier avant toute fonction « récupérer mes PDF ».
- Clé partagée = quotas partagés pour tous les utilisateurs de l'instance : cache et rate limit.
- Les identifiants ont été échangés en clair dans une conversation : **les régénérer** avant une mise en production.

## Implementation notes

- **Proxy** (`server/ravelry.ts`, 2026-12-04) : gestionnaire pur `Request → Response` (fetch et horloge injectés), déployable sur un Worker de type Cloudflare via `server/worker.ts` ; mode d'emploi dans `server/README.md`. Lecture seule : `GET` sur la recherche et le détail d'un patron, liste blanche de chemins et de paramètres (requête ≤ 200 caractères, `page_size` ≤ 50, tris et métiers fermés), 30 requêtes par minute et par client, cache de 5 minutes (200 entrées). Les erreurs ne contiennent jamais d'identifiants. Les identifiants ne vivent que dans les variables du proxy.
- **Client** (`src/features/ravelry/ravelryClient.ts`) : valide les réponses avec zod, n'accepte que des photos en https et reconstruit le lien Ravelry à partir d'un permalien sûr ou de l'identifiant. L'interface `PatternSource` est déclarée dans `src/domain/patternsource/`.
- **Écran (2026-12-04, maquette `docs/mockups/ravelry-dropbox.html`)** : « Trouver un patron sur Ravelry » vit dans « Mes projets » (`src/features/ravelry/RavelryScreen.tsx`) : recherche paginée, fiche du patron, « Créer un projet avec ce nom ». Ravelry ne sert qu'à trouver un patron et pré-remplir le nom du projet : le PDF se télécharge sur Ravelry, l'application ne le récupère pas (clé en lecture seule). L'entrée n'apparaît que si `VITE_RAVELRY_PROXY_URL` est renseignée (URL publique du proxy, pas un secret) et se grise hors ligne.
- **CORS** : quand le proxy est sur un autre domaine que l'application, `ALLOWED_ORIGIN` (une seule origine, jamais `*`) autorise ce site ; voir `server/README.md`.
- **À faire** : déployer le proxy et essayer la recherche sur un vrai téléphone.
