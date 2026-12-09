# ADR-0007 : Reconnaissance et fusion de grilles côté client, avec calibrage manuel de secours

**Date** : 2026-12-03
**Status** : partially implemented (v1, 2026-12-04)
**Deciders** : Nicolas M.

## Context

Pour que le marqueur de rang avance du bon pas, il faut connaître la géométrie de la grille (lignes, colonnes, cellules). Les patrons ont des grilles vectorielles, scannées, avec légendes, parfois découpées en plusieurs grilles (bordure gauche + motif + bordure droite, sur plusieurs pages) à fusionner en un rang logique. La détection ne sera jamais parfaite.

## Decision

- **Détection côté client**, dans un Web Worker : rendu de la page en bitmap, détection des lignes horizontales/verticales (projection de profils + transformée de Hough simple, ou OpenCV.js chargé à la demande si nécessaire), puis déduction de la matrice de cellules.
- Pour les PDF vectoriels, exploiter d'abord les opérateurs de tracé de pdf.js (plus fiable que l'image).
- **Toujours un calibrage manuel de secours** : l'utilisateur ajuste origine, hauteur de rang, largeur de maille ; le résultat est stocké dans `Chart`.
- **Fusion** : un `MergedChart` référence plusieurs `Chart` (ordre, page, décalage) et expose une `row(n)` concaténée ; le marqueur parcourt cette ligne logique unique.
- Détection de la **légende** (symbole → opération) en option ; sinon saisie manuelle, épinglée sous la grille.
- Les algorithmes sont des fonctions pures sur `ImageData` : testables avec des images de référence (fixtures).

## Implementation (v1)

Première tranche, validée sur maquette (`docs/mockups/chart-import.html`) :

- **Géométrie seule** : `PageGrid` = cadre en fractions de la page + colonnes + rangs, rattaché à un PDF et une page (`Project.pageGrid`, patrons écrits). La page du PDF reste l'image de la grille ; on surligne le rang (le diagramme se répète : `diagramRow`) et on marque la colonne. Pas de reconnaissance des symboles ni de légende.
- **Détection** (`domain/pagegrid/detect.ts`, pure sur une image en niveaux de gris) : filets horizontaux et verticaux (plus longue suite d'encre par ligne, regroupés), puis la plus longue suite au pas régulier (±25 %), au moins trois filets par sens. Rendu hors écran à 1000 px de large sur le fil principal (`proposeGrid`) ; le Web Worker et les opérateurs de tracé de pdf.js restent à faire si les performances ou les PDF scannés l'exigent.
- **Toujours une proposition** : cadre vert en surimpression, « Utiliser / Corriger / Ignorer » ; rien n'est enregistré avant « Utiliser ». Repli manuel : coins du cadre déplaçables (glisser ou flèches) et colonnes/rangs en −/＋.
- Une grille par projet à l’origine ; plusieurs grilles par projet (une suivie) depuis l’ADR-0012. La fusion en une grille (`MergedChart`) reste à faire.
- Le suivi prend autant de colonnes que la grille (`totalStitches`) ; la retirer revient à une colonne. Sauvegarde v3 : champ `pageGrid` optionnel, validé par les règles du domaine.

## Alternatives Considered

### Alternative 1 : Service de vision/IA serveur
- **Why not** : coût, vie privée, hors ligne impossible.

### Alternative 2 : Calibrage 100 % manuel
- **Why not** : c'est précisément la corvée que la spec veut supprimer ; gardé comme repli.

## Consequences

### Positive
- Fonctionne hors ligne, données privées, repli toujours disponible.

### Negative
- Heuristiques à affiner sur de vrais patrons.

### Risks
- Faux positifs de détection : afficher la grille détectée en surimpression pour validation avant de l'utiliser, jamais d'activation silencieuse.

## Implementation notes

- **Détection hors du fil principal (2026-12-04)** : `src/workers/detectGrid.worker.ts` exécute la détection ; `detectInWorker` lui envoie l'image en niveaux de gris, attend au plus 10 s et retombe sur `detectGrid` sur le fil principal si le worker est absent, échoue ou ne répond pas. `proposeGrid` reste une proposition, jamais appliquée seule. Un test Playwright vérifie, sur le build, qu'une grille 8 × 6 tracée dans un PDF est proposée.
- Toujours à faire : fusion de plusieurs grilles (`MergedChart`) et reconnaissance des symboles.
