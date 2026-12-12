# ADR-0013 : Grilles et compteurs liés, place propre à chaque grille, marqueurs au choix

**Date** : 2026-12-12
**Status** : accepted
**Deciders** : Nicolas M.

## Context

Retour d'une utilisatrice : « si on tricote 10 rangs qui passent sur 3 grilles, le compteur affiche 30 rangs au lieu de 10 ». Un devant se tricote souvent sur plusieurs grilles côte à côte ; on passe de l'une à l'autre sur le même rang. Ailleurs, deux grilles se tricotent chacune à leur tour et doivent garder leur place. S'y ajoutent : deux compteurs qui doivent avancer ensemble, la couleur des marqueurs, un rang inversé plus lisible, un curseur de colonne posé où l'on veut, et les PDF à portée depuis le haut de l'écran. Maquette validée : `docs/mockups/retours-qa-grilles-compteurs.html` (ADR-0008).

Remplace, dans l'ADR-0012, la règle « suivre une grille fait de son rang 1 le rang en cours » (`startRow`).

## Decision

- **Place par grille** : `PageGrid.done` (rangs tricotés sur cette grille) remplace `startRow`. Le rang affiché en découle (`gridRow`). Changer de grille suivie ne touche à la place d'aucune.
- **Grilles liées** : des grilles de même étiquette `link` se tricotent sur les mêmes rangs. « Rang suivant » avance la grille suivie et ses liées, et ne compte **qu'un** rang au projet (`trackProject`).
- **Compteurs attachés à une grille** : `gridId` (compteurs `follow` et `rule` seulement) ; absent, le compteur suit tout le projet, comme avant. Un rang tricoté ailleurs le laisse en place (son `startRow` se décale) et ses rappels se taisent (`advancedOn`).
- **Compteurs liés entre eux** : même étiquette `link`, lien symétrique ; fusionner deux groupes n'en fait qu'un, un groupe d'un seul se dissout. « + » et « − » de l'un font bouger les autres d'un cran ; sur un rang, chaque compteur d'un groupe avance d'**un seul** cran, même si plusieurs l'entraînent. Une règle ne dépasse jamais son nombre de fois.
- **Journal des rangs** : `Tracker.trail` retient, par rang, les grilles tricotées, les compteurs entraînés par un lien et ceux restés sur place, pour que « − » défasse exactement ce que « Rang suivant » a fait. Sans journal (projet d'avant), « − » agit sur les grilles affichées et n'entraîne aucun compteur lié.
- **Refaire** : « − » garde le rang défait (`Tracker.redo`) ; « Rang suivant » le refait à l'identique tant que les grilles affichées, les compteurs et leurs liens n'ont pas changé. Une grille au rang 1 ne gagne donc pas de rang en corrigeant une erreur.
- **Gestes sur des compteurs liés** : `Tracker.taps` retient les compteurs qui ont réellement bougé ; le geste inverse ne défait que ceux-là (une règle terminée ou un compteur à 0 restent tels quels).
- **Bornes** : le journal garde 5 000 rangs et 20 gestes ; une sauvegarde importée est refusée au-delà de 500 compteurs ou 200 grilles.
- **Colonne** : `Tracker.stitchOffset` (0 à 1) garde la place du trait dans sa case ; plus d'aplat sur la colonne, un trait et le numéro en pastille.
- **Marqueurs** : `Project.markerStyle` (couleurs `#rrggbb` du rang, de la colonne, du voile, alternance pair / impair sur le rang du projet). Modes « Surligné / Inversé / Masqué » ; inversé, le rang en cours reste nu et le reste est voilé.
- **Documents en haut** : « 📘 » à gauche des pages ouvre « Documents et grilles ». Retirer un PDF retire ses notes, ses gribouillis et ses grilles (`removeDocumentGrids`), en deux appuis.
- **Sauvegarde v5** : les nouveaux champs sont facultatifs ; `migrateProject` calcule `done` depuis l'ancien `startRow` (grille suivie ; les autres repartent de leur rang 1).

## Alternatives Considered

### Alternative 1 : avancer toutes les grilles du patron à chaque rang
- **Why not** : deux grilles tricotées à tour de rôle (talon, puis pied) perdraient leur place.

### Alternative 2 : garder `startRow` et le recalculer à chaque changement de grille
- **Why not** : la place dépendrait de l'ordre des changements ; un nombre de rangs tricotés se lit et se corrige directement.

### Alternative 3 : liens à sens unique (un compteur « maître »)
- **Why not** : une notion de plus à régler pour l'utilisatrice, et « − » sur le compteur entraîné deviendrait ambigu.

## Consequences

### Positive
- Trois grilles côte à côte comptent 10 rangs pour 10 rangs tricotés.
- Les projets existants gardent leurs compteurs sur tout le projet.

### Negative
- Une sauvegarde v5 ne se relit pas dans une version plus ancienne de l'application.
- Le journal grossit avec les rangs tricotés sur des grilles ou avec des compteurs liés (quelques dizaines d'octets par rang).

### Risks
- La migration ne sait pas combien de rangs ont été tricotés sur les grilles non suivies : elles repartent au rang 1, à corriger dans la fiche de la grille.
