# Proxy Ravelry

Petit relais en lecture seule vers l'API publique de Ravelry (ADR-0004) : la PWA n'embarque jamais
d'identifiants, ils vivent ici, côté serveur.

- `GET /api/ravelry/patterns/search?query=&page=&page_size=&sort=&craft=`
- `GET /api/ravelry/patterns/:id`

Tout le reste est refusé. Paramètres en liste blanche, 30 appels par minute et par client, réponses
gardées 5 minutes, `User-Agent` dédié. Les erreurs ne disent rien de la configuration ni des identifiants.

## Déploiement (Cloudflare Worker)

1. Créer les clés « Basic Auth / read only » sur <https://www.ravelry.com/pro/developer>.
2. Les enregistrer comme secrets du Worker, jamais dans le dépôt :
   `wrangler secret put RAVELRY_USERNAME` puis `wrangler secret put RAVELRY_PASSWORD`.
3. Si la PWA est sur un autre domaine que le Worker, définir la variable `ALLOWED_ORIGIN` (une seule origine, par exemple `https://tricot.example`, jamais `*`) ; côté PWA, `VITE_RAVELRY_PROXY_URL` pointe vers le Worker. Sur le même domaine, rien à définir.
4. Publier `server/worker.ts`, et router `/api/ravelry/*` du domaine de la PWA vers ce Worker (ou l'appeler directement sur son propre domaine).

En local, copier `.env.example` vers `.env.local` (ignoré par git). Les tests (`npm test`) n'ont besoin
d'aucun identifiant : ils utilisent un faux `fetch`.
