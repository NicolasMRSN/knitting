# ADR-0003 : Rendu PDF avec pdf.js et couche d'annotation séparée

**Date** : 2026-12-03
**Status** : proposed
**Deciders** : Nicolas M.

## Context

Il faut afficher n'importe quel PDF de patron, superposer un marqueur de rang (classique ou inversé), des annotations (dessin à main levée, surlignage, notes), des Magic Markers et une légende épinglée, sans jamais modifier le PDF d'origine.

## Decision

- Rendu avec **pdf.js** (`pdfjs-dist`) dans un `<canvas>`, worker dédié.
- Les superpositions sont une **couche indépendante** (SVG ou canvas transparent) alignée sur les coordonnées de la page, stockées en **coordonnées normalisées (0–1)** par page : zoom et rotation sans perte.
- Le marqueur inversé = masque semi-opaque sur tout sauf la bande du rang courant.
- Le PDF n'est jamais réécrit ; l'export annoté est un traitement à part, hors MVP.

## Alternatives Considered

### Alternative 1 : `<iframe>`/viewer natif du navigateur
- **Why not** : aucun contrôle sur les coordonnées ni les couches, comportement différent par navigateur (surtout iOS).

### Alternative 2 : Écrire les annotations dans le PDF (pdf-lib)
- **Why not** : destructif, lourd, et casse l'idée « un patron, plusieurs projets ».

## Consequences

### Positive
- Annotations propres à chaque projet, réversibles, légères à stocker.
- Marqueurs calculés depuis la géométrie de grille (ADR-0007).

### Negative
- pdf.js ajoute du poids : chargement différé du viewer.

### Risks
- Gros PDF scannés sur mobile : rendu par page et par tuiles, libération des pages hors écran.
