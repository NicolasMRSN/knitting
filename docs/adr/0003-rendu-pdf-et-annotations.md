# ADR-0003 : Rendu PDF avec pdf.js et couche d'annotation séparée

**Date** : 2026-12-03
**Status** : accepted (lecteur livré ; annotations et captures à venir)
**Deciders** : Nicolas M.

## Context

Il faut afficher n'importe quel PDF de patron, superposer un marqueur de rang (classique ou inversé), des annotations (dessin à main levée, surlignage, notes), des Magic Markers et une légende épinglée, sans jamais modifier le PDF d'origine.

## Decision

- Rendu avec **pdf.js** (`pdfjs-dist`) dans un `<canvas>`, worker dédié.
- Les superpositions sont une **couche indépendante** (SVG ou canvas transparent) alignée sur les coordonnées de la page, stockées en **coordonnées normalisées (0–1)** par page : zoom et rotation sans perte.
- Le marqueur inversé = masque semi-opaque sur tout sauf la bande du rang courant.
- Le PDF n'est jamais réécrit ; l'export annoté est un traitement à part, hors MVP.

### Mise en œuvre du lecteur (livrée)

- pdf.js est importé **à la demande** derrière une interface `PdfEngine` (`open`, `pageSize`, `render`, `destroy`) : l'UI et les tests n'en dépendent pas, un faux moteur sert aux tests. L'adaptateur copie les octets (`slice(0)`), chaîne les rendus par canvas et les annule au démontage.
- Le worker est empaqueté (`?url`) et **précaché** par le service worker (glob `mjs`, limite portée à 4 Mio) : le PDF s'affiche hors ligne.
- Une page est traitée comme une « grille » 1×1 : le zoom/déplacement réutilise `viewport.ts` (un seul `transform`). Le canvas est rendu à `points × renderScale` (paliers de 0,5, entre 1 et 4, tenant compte du `devicePixelRatio`) puis mis à l'échelle en CSS.
- Les PDF sont **rattachés à un Projet** (table Dexie `documents`, schéma v2 avec migration testée) et stockés en `ArrayBuffer` ; les listes ne ramènent jamais les octets. Plusieurs PDF par projet (tricot mystère).
- **L'export JSON ne contient pas les PDF** (métadonnées seulement) : un PDF est volumineux et le sauvegarder en base64 alourdirait l'export. Conséquence : après un import sur un autre appareil, il faut rajouter les PDF. À revoir avec l'ADR-0005 (sauvegarde par fichier).
- La page regardée et la taille du conteneur de notes sont de l'état d'écran, non persistés.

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
