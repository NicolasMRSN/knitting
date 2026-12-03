# ADR-0009 : Marqueurs magiques — colorer et compter les mailles identiques

**Date** : 2026-12-03
**Status** : proposed
**Deciders** : Nicolas M.

## Context

Sur une grande grille, l'œil se perd. knitCompanion propose les « Magic Markers » : on touche une case d'exemple, la baguette colore toutes les cases portant le même symbole, et un nombre s'affiche sur les suites de cases de même couleur pour ne plus les compter du doigt (là où se font le plus d'erreurs). Trois besoins ressortent : **couleur libre et nommée** (elle doit correspondre à la vraie pelote, notamment en jacquard), **correction case par case** (la détection d'une grille importée peut se tromper, ADR-0007), **nombres sur les suites de plus de 3 cases**, affichables ou masquables.

## Decision

- Un **`MagicMarker { id, name, color, symbolId }`** est une annotation du **Projet** (couche séparée, comme les annotations PDF, ADR-0003) ; le Patron reste immuable. Les couleurs nommées sont réutilisables d'un projet à l'autre (palette de l'utilisateur).
- Le symbole est celui du **modèle de grille** (`Chart` / `Legend`), jamais une comparaison de pixels : « case vide » (endroit), point (envers), rond vide (jeté) font partie des symboles de base compris de tous, sans légende affichée.
- **Résolution pure** dans `src/domain/charts/markers.ts` : `resolveMarker(chart, markers, overrides, row, col)` — une **correction manuelle** (`overrides[row,col] = markerId | null`) l'emporte, sinon le premier marqueur portant le symbole de la case.
- **Nombres** : `runs(resolvedRow, minLength = 4)` renvoie les suites de cases consécutives de même marqueur ; un nombre est affiché au centre de chaque suite. Réglage `showRunCounts` par projet (case à cocher).
- **Flux UI** (maquette `playground.html`, bouton 🪄) : 1) toucher une case d'exemple, 2) choisir une couleur et la nommer, 3) « Colorer N cases » ; ensuite chaque marqueur est renommable, recolorable, supprimable en deux taps ; le mode « case par case » ajoute/retire une case d'un tap. Pendant l'édition le panneau remplace temporairement les notes et la bande de pages PDF (la grille garde toute la place) ; le quadrillage reste visible par-dessus les couleurs.
- Les marqueurs sont **persistés à chaque modification** (IndexedDB, ADR-0002) et inclus dans l'export JSON.

## Alternatives Considered

### Alternative 1 : Colorer par comparaison d'image (OCR/pixels) sur le PDF
- **Why not** : fragile et inutile une fois la grille modélisée ; la correction manuelle ressemble de toute façon à un overlay de cases.

### Alternative 2 : Couleurs prédéfinies sans nom
- **Why not** : en jacquard la couleur à l'écran doit refléter la laine ; sans nom, impossible de réutiliser « Fond écru » d'un patron à l'autre.

## Consequences

### Positive
- Moteur pur et testable (résolution, suites) ; lecture de grille nettement plus rapide.
- Correction manuelle : la détection reste une proposition (règle 7 de CLAUDE.md).

### Negative
- Un état de plus à persister et à exporter ; recalcul des suites à chaque modification (1 920 cases en démo : négligeable).

### Risks
- Grilles très grandes (> 100 × 200) : calculer les suites par ligne visible seulement ; couvert par des tests de performance.
- Conflits de symboles quand deux marqueurs visent le même symbole : l'UI réutilise le marqueur existant plutôt que d'en créer un second.
