# ADR-0012 : Plusieurs grilles par patron écrit, coloriage à la main, rangs sans total

**Date** : 2026-12-09
**Status** : accepted
**Deciders** : Nicolas M.

## Context

Premiers retours d'une utilisatrice sur un vrai patron : un PDF contient souvent plusieurs diagrammes (une grille pour le talon, une autre pour le pied) ; on veut y colorer des cases comme avec les marqueurs magiques, la grille doit avoir son conteneur avec les notes dessous (et non la page entière), la colonne doit toujours être visible, la reconnaissance automatique doit se demander (pas se lancer seule) et se corriger en tapant les nombres, et le nombre de rangs n'est pas toujours connu. Maquette validée : `docs/mockups/retours-grilles-pdf.html` (ADR-0008).

## Decision

- **Plusieurs grilles** : `Project.pageGrids` (liste) et `activeGridId` remplacent `pageGrid`. Chaque `PageGrid` a un `id`, un `name`, un PDF et une page, un `startRow` et des `marks`. **Une seule grille est suivie à la fois** : la suivre fait de son rang 1 le rang en cours (`startRow` = rang du projet), le suivi prend ses colonnes (`totalStitches`). La première grille ajoutée est suivie d'office ; retirer la suivie suit la suivante, retirer la dernière revient à une colonne. Les autres s'affichent en pointillés, avec leur nom.
- **Migration** : un ancien `pageGrid` devient `pageGrids: [Grille 1]` à la lecture (Dexie, `migrateProject`) et à l'import (sauvegarde **v4**, les v1 à v3 restent lisibles). Rien n'est réécrit tant que rien ne change.
- **Conteneur de la grille suivie** (`GridZone`) : la zone du PDF où elle se trouve, à hauteur fixe, « tout voir » au départ, numéros de rang et de colonne, rang surligné, colonne marquée, barre ◀ ▶ ; toucher une case place la colonne. Les notes (page du PDF, captures) restent dessous, réduites ; sans grille, ou pendant l'ajout, elles reprennent toute la place (règle 8).
- **Ajout** : « ＋ Grille » est **dans la rangée du haut** (avec « ✏️ Dessiner »), le seul endroit où l'on en ajoute ; la zone de rappel ne porte plus ni ajout de grille, ni suivi, ni marqueur de colonne. La détection part dès l'ajout et propose un cadre (ADR-0007) ; on ajuste les coins au doigt (poignées de 44 px), qui s'aimantent aux filets détectés dans un rayon de 24 px (`detectPage` rend la proposition **et** tous les filets, `snapToLines`). Rien trouvé : cadre au milieu de la page. « ↻ Chercher à nouveau » relance la recherche. Pendant l'ajout, la fenêtre du haut montre la page entière, les autres grilles en pointillés.
- **Dessin** : « ✏️ Dessiner » donne la page entière à la fenêtre du haut ; les gribouillis restent visibles sur la grille recadrée.
- **Marqueur de colonne** : une poignée glissable au doigt (`columnAtX`), la vue (`panToInclude`) suit le trait quand on avance zoomé ; la barre ◀ ▶ reste.
- **Marqueurs magiques** : ils colorent n'importe quelle grille du patron (sélecteur de grille), jamais hors grille.
- **PDF : pincement seul**, plus de boutons −/＋ de zoom (ils gênaient le placement des coins) ; la grille de démonstration les garde.
- **« Importer… »** accepte un PDF (rejoint le patron) ou une sauvegarde JSON ; les sections du nouveau projet sont expliquées à l'écran.
- **Coloriage 🪄 sur le PDF** : on ne reconnaît pas les symboles, les cases se colorent donc **à la main, une par une**, dans une palette fermée (`MARK_COLORS`) ; `marks` associe `"rang,colonne"` à une couleur ; les suites de plus de 3 (`markRuns`, même règle que ADR-0009) portent leur nombre, que `showRunCounts` affiche ou cache. Les marques suivent le projet (sauvegarde, export). La grille de démonstration garde ses marqueurs magiques inchangés.
- **Rangs facultatifs** : `Tracker.totalRows` devient optionnel. Sans total, le rang se compte sans fin (plafonné à 1 000 000 par la sauvegarde) et « Rang suivant » n'est jamais grisé ; un total peut être ajouté plus tard avec ✎.
- Dropbox et Ravelry ne s'affichent que si `VITE_DROPBOX_APP_KEY` / `VITE_RAVELRY_PROXY_URL` sont définies au build : un déploiement sans elles ne montre ni l'un ni l'autre.

## Alternatives Considered

### Alternative 1 : une seule grille par page, plusieurs pages
- **Why not** : un PDF met souvent deux diagrammes sur la même page.

### Alternative 2 : suivre toutes les grilles en même temps
- **Why not** : un seul rang de projet ; deux grilles à rang « actif » rendraient la position ambiguë. Suivre l'une et regarder les autres suffit.

### Alternative 3 : reconnaître les symboles pour colorer automatiquement
- **Why not** : hors périmètre (ADR-0007) ; la coloration manuelle répond au besoin (repérer des suites) sans fausse certitude.

## Consequences

### Positive
- Les patrons à plusieurs diagrammes se suivent ; le coloriage et les nombres de suites existent aussi hors grille de démonstration.
- Les projets et sauvegardes existants s'ouvrent sans action.

### Negative
- Le format de sauvegarde passe en v4 : une sauvegarde v4 ne se relit pas dans une ancienne version de l'application.
- Suivre une autre grille remet son rang 1 au rang en cours : changer de grille en plein milieu demande d'y penser.

### Risks
- Une grille suivie dans un PDF autre que celui affiché : l'écran le dit et propose de l'afficher plutôt que de montrer une zone vide.
