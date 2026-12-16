# knitting — compagnon de tricot open-source (PWA)

Application web progressive, **local-first et hors ligne**, qui joue le rôle de « program counter » d'un patron de tricot : suivi de rang/maille, compteurs, lecture de grilles PDF, rappels. Inspirée de knitCompanion (voir le guide `knitCompanion-expliqué-aux-développeurs.pdf`, hors dépôt). Licence MIT. Langue du produit et de la doc : **français** (code et identifiants en anglais, i18n prévue dès le départ).

## Vocabulaire (métier ↔ code)

| Tricot | Code | Notes |
|---|---|---|
| Patron | `Pattern` | Définition immuable : PDF(s) + grilles. « La classe » |
| Projet | `Project` | Instance d'un patron avec son état. Un patron → N projets |
| Rang / colonne | `rowPointer` / `stitchPointer` | Le program counter. Colonne = ligne glissable, persistante d'un rang à l'autre |
| Grille / légende | `Chart` / `Legend` | Matrice de symboles / table symbole → opération |
| Marqueur de rang | `RowMarker` | Mode `band` (surligné), `inverted` (voile tout sauf le rang) ou `off` ; couleurs au choix, voile alterné rang pair / impair (`Project.markerStyle`, ADR-0013). Le marqueur de colonne se masque à part (`Project.columnHidden`) |
| Marqueur magique (🪄) | `MagicMarker` | Symbole + couleur nommée : colore toutes les cases identiques, nombres sur les suites > 3 (ADR-0009). Annotation du Projet, ≠ `RowMarker`. Opacité réglable (20–100 %) par marqueur (`MagicMarker.opacity`) et, sur les grilles du PDF, par couleur (`Project.markOpacity`) |
| Compteur | `Counter` (`manual` / `follow` / `rule`) | Créé à la main : un nom + « quand il monte » (ADR-0006) ; peut ne compter que les rangs d'une grille (`gridId`) et avancer avec d'autres (`link`, ADR-0013) |
| Mise en forme, « en même temps » | `Counter` de `kind: 'rule'` | « tous les N rangs, K fois », dérivé du rang courant |
| Motif / répétitions | `Counter` de `kind: 'follow'` avec `every` | Boucle de N rangs + compte des répétitions |
| Tricot mystère | `PatternDocument[]` | PDF ajoutés au fil des semaines |
| Capture de zone, « note » | `Clip` | Zone d'une page du PDF (coordonnées normalisées 0–1), affichée à la place de la page dans les notes ; ni image ni copie du PDF (ADR-0003) |
| Gribouillis | `Stroke` | Trait à main levée sur une page du PDF (coordonnées normalisées 0–1, palette fermée, gomme au trait) ; couche à part, même pour une capture (ADR-0003) ; chaque trait appartient à une `zone` (`'zone'` = fenêtre de la grille, `'notes'` = aperçu du bas) et ne s'affiche que là ; en zone `'zone'` il porte aussi le `gridId` de sa grille (ADR-0012) |
| Patron écrit, section | `hasChart: false`, `Section` | Projet sans grille : un seul rang sur la somme des rangs des sections (facultatif : sans total, le rang se compte sans fin), qui ne servent qu'à dire où l'on en est (ADR-0011, ADR-0012) |
| Grille du PDF | `PageGrid` (`Project.pageGrids`, une suivie : `activeGridId`) | Diagramme repéré sur une page du PDF d'un patron écrit, plusieurs possibles : cadre en fractions de la page, colonnes, rangs (rang 1 en bas, colonne 1 à droite), lignes déplaçables une à une (`columnCuts`/`rowCuts`), cases colorées à la main ou par reconnaissance des cases semblables (`marks`, 🪄). Le PDF reste l'image : on surligne le rang et marque la colonne, sans reconnaître les symboles. Détection = proposition, validée ou corrigée à la main (ADR-0007, ADR-0012). Chaque grille garde sa place (`done`) ; des grilles liées (`link`) se tricotent sur les mêmes rangs (ADR-0013) |
| Lecture | `Project.reading` | Où l'on en est dans les PDF : PDF, page et capture regardés, retrouvés à la réouverture du projet. Écrite dès que le PDF est ouvert ; un PDF disparu est ignoré |

## Stack (voir `docs/adr/`)

Vite + React 19 + TypeScript strict, PWA (`vite-plugin-pwa`), IndexedDB via Dexie, pdf.js, Vitest + Testing Library + Playwright. Proxy serveur minimal pour Ravelry (`server/`). Détail et justification : [docs/adr/README.md](docs/adr/README.md).

## Architecture

```
src/
  domain/        logique métier PURE (counters, shaping, reminders, charts) — aucun import React/Dexie/DOM
  data/          Dexie (schéma, migrations, repositories), import/export JSON
  features/      une feature = un dossier (tracker, counters, pdf-viewer, annotations, ravelry, tools…)
  ui/            composants génériques accessibles + design tokens
  workers/       détection de grilles (Web Worker, repli sur le fil principal)
server/          proxy Ravelry (secrets serveur uniquement), gestionnaire pur testé
e2e/             tests Playwright (suivi, patron écrit, détection de grille, hors ligne)
docs/adr/        décisions d'architecture
docs/mockups/    maquettes HTML (playground ui-canvas)
```

Règle de dépendance : `ui` → `features` → `domain` ; `data` implémente des interfaces déclarées dans `domain`. Le domaine ne dépend de rien.

## Règles non négociables

1. **Le moteur de compteurs est pur et testé en premier (TDD)** : `next` puis `prev` = identité, bornes, modulo, limites des règles de mise en forme (ADR-0006). Une erreur ici fait défaire du tricot.
2. **Jamais d'identifiants Ravelry dans le code, le bundle ou git.** Ils vivent dans `.env.local` (ignoré) et dans les variables du proxy ; seul `.env.example` est versionné (ADR-0004). Ne jamais les afficher dans une réponse, un log ou un ADR.
3. **Hors ligne d'abord** : tout ce qui sert à tricoter (suivi, compteurs, PDF, annotations) fonctionne sans réseau. Le réseau n'est requis que pour Ravelry/Dropbox.
4. **Ne jamais perdre l'état utilisateur** : écritures IndexedDB à chaque tap, migrations de schéma testées, export JSON toujours disponible (ADR-0002/0005).
5. **Le PDF d'origine n'est jamais modifié** ; annotations et marqueurs sont une couche séparée en coordonnées normalisées (ADR-0003).
6. **UI utilisable d'une main, mains occupées** : cibles ≥ 44 px pour les actions de tricot (rang −/＋, compteurs +/−) et ≥ 36–40 px pour les contrôles secondaires (pages PDF, notes, zoom, onglets), gros boutons +/−, contraste élevé, aucun geste uniquement-gestuel, `prefers-reduced-motion` respecté, WCAG 2.2 AA.
7. **Détection de grille = proposition, jamais silencieuse** : toujours validable et corrigeable à la main (ADR-0007).
8. **Un seul écran de suivi, sans scroll sur un téléphone courant** : bandeau des pages du PDF (au-dessus) + grille + conteneur de notes zoomable (page du PDF ou captures de motifs complexes, à la place d'une légende : on part du principe que les symboles de base sont connus), en onglets (une rangée « PDF » dès qu'il y en a plusieurs, une rangée « Notes ») avec un menu ⋯ pour créer, renommer, supprimer une note, ajouter un PDF, dessiner et régler la taille + compteurs ensemble ; barre d'action et navigation en flux (jamais `sticky` par-dessus le contenu) pour ne rien masquer. Les compteurs se créent, se renomment et se suppriment à la main (suppression en deux taps), on n'impose pas de paramétrer depuis le patron.
9. **Grille : ~20 rangs visibles, la ligne surlignée se déplace** (la vue ne suit que près du bord) ; la grille est **une image dans un conteneur fixe** (comme knitCompanion et un SVG) : un seul `transform` (échelle uniforme + déplacement), tout le tableau tient dans le conteneur en dézoomant (« tout voir »), glisser pour déplacer, pincement à deux doigts **et** boutons −/⤢/＋ (jamais un geste seul) sur la grille de démonstration ; **sur le PDF, pincement seul** (pas de boutons −/＋ : ils gênent pour placer les coins d'une grille), double-tap = tout voir ⇄ zoom de travail centré sur le rang/la colonne en cours. Le quadrillage ne disparaît jamais (épaisseur constante à l'écran). Symboles dessinés en formes (pas en texte) ; numéros de rang/colonne hors de l'image, espacés quand c'est serré. La poignée de colonne et le rang surligné restent déplaçables à tout niveau de zoom (sur le PDF, la vue suit le trait quand on avance zoomé). Rang 1 en bas, comme un diagramme, et colonne 1 à **droite** : la grille se lit de droite à gauche (`colLeft` dans `viewport.ts` est le seul endroit qui connaît ce sens ; la maquette `playground.html` a encore la colonne 1 à gauche).

## Commandes

```
npm run dev            # serveur de dev Vite (le proxy Ravelry vit dans server/, voir server/README.md)
                       # VITE_RAVELRY_PROXY_URL / VITE_DROPBOX_APP_KEY (publiques) activent Ravelry et Dropbox dans « Mes projets »
npm test               # Vitest (unitaires + composants) ; npm run test:coverage pour la couverture
npm run test:e2e       # Playwright sur le build (Chrome du poste) : suivi, patron écrit + PDF, hors ligne
npm run lint && npm run typecheck && npm run build
```

Seuils de couverture appliqués par `vite.config.ts` : ≥ 80 % global, 100 % sur `src/domain/`. La maquette validée vit dans `docs/mockups/playground.html` (référence visuelle et comportementale ; le code fait foi une fois la fonctionnalité livrée, ADR-0008).

## Workflow de développement

1. **Maquette d'abord** pour toute feature UI : fichier HTML autonome dans `docs/mockups/`, ouvert avec le skill `ui-canvas` (ADR-0008). Pas de code UI avant validation.
2. Décision structurante → nouvel ADR (skill `architecture-decision-records`), numéro suivant, index mis à jour.
3. **TDD** (skill `tdd-workflow`, agent `tdd-guide`) ; couverture ≥ 80 %, 100 % sur `src/domain/`.
4. Revue avant commit : agents `code-reviewer`, `typescript-reviewer`, `react-reviewer` ; `security-reviewer` dès qu'on touche au proxy, à l'import PDF ou au stockage ; `a11y-architect` pour les composants interactifs.
5. Commits **Conventional Commits** (`feat:`, `fix:`, `docs:`…). Petits commits, une intention chacun.

## Configuration `.claude/`

Sélection volontairement réduite, issue d'ECC :
- **agents** : `planner`, `architect`, `code-reviewer`, `typescript-reviewer`, `react-reviewer`, `security-reviewer`, `tdd-guide`, `e2e-runner`, `a11y-architect`, `react-build-resolver`.
- **rules** : `common/`, `typescript/`, `react/`, `web/` (hors fichiers `hooks.md` propres à Claude Code).
- **skills** : `architecture-decision-records`, `ui-canvas`, `vite-patterns`, `react-patterns`, `typescript-patterns`, `tdd-workflow`, `react-testing`, `e2e-testing`, `frontend-a11y`, `security-review`, `frontend-design-direction`.

Ajouter un élément seulement s'il répond à un besoin réel du projet.

## Pièges connus

- Le dépôt `walkerkq/ravelRy` est un **package R** : référence d'endpoints uniquement, pas une dépendance. Les `+` dans `patterns.json?ids=1+2+3` ne doivent pas être encodés.
- La clé Ravelry `read-…` ne donne accès qu'aux données publiques ; bibliothèque et PDF achetés exigent OAuth 2 (hors MVP).
- iCloud n'est pas accessible à une PWA : sauvegarde par fichier exporté (ADR-0005).
- Safari/iOS peut purger IndexedDB : appeler `navigator.storage.persist()`.
