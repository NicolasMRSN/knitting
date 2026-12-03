# ADR-0007 : Reconnaissance et fusion de grilles côté client, avec calibrage manuel de secours

**Date** : 2026-12-03
**Status** : proposed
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
