# ADR-0012 : Plusieurs grilles par patron écrit, coloriage à la main, rangs sans total

**Date** : 2026-12-09
**Status** : accepted (la règle « suivre une grille repart de son rang 1 » est remplacée par l'[ADR-0013](0013-grilles-et-compteurs-lies-place-par-grille.md))
**Deciders** : Nicolas M.

## Context

Premiers retours d'une utilisatrice sur un vrai patron : un PDF contient souvent plusieurs diagrammes (une grille pour le talon, une autre pour le pied) ; on veut y colorer des cases comme avec les marqueurs magiques, la grille doit avoir son conteneur avec les notes dessous (et non la page entière), la colonne doit toujours être visible, la reconnaissance automatique doit se demander (pas se lancer seule) et se corriger en tapant les nombres, et le nombre de rangs n'est pas toujours connu. Maquette validée : `docs/mockups/retours-grilles-pdf.html` (ADR-0008).

## Decision

- **Plusieurs grilles** : `Project.pageGrids` (liste) et `activeGridId` remplacent `pageGrid`. Chaque `PageGrid` a un `id`, un `name`, un PDF et une page, un `startRow` et des `marks`. **Une seule grille est suivie à la fois** : la suivre fait de son rang 1 le rang en cours (`startRow` = rang du projet), le suivi prend ses colonnes (`totalStitches`). La première grille ajoutée est suivie d'office ; retirer la suivie suit la suivante, retirer la dernière revient à une colonne. Les autres s'affichent en pointillés, avec leur nom.
- **Migration** : un ancien `pageGrid` devient `pageGrids: [Grille 1]` à la lecture (Dexie, `migrateProject`) et à l'import (sauvegarde **v4**, les v1 à v3 restent lisibles). Rien n'est réécrit tant que rien ne change.
- **Conteneur de la grille suivie** (`GridZone`) : la zone du PDF où elle se trouve, à hauteur fixe, « tout voir » au départ, numéros de rang et de colonne, rang surligné, colonne marquée, barre ◀ ▶ ; toucher une case place la colonne. Les notes (page du PDF, captures) restent dessous, réduites ; sans grille, ou pendant l'ajout, elles reprennent toute la place (règle 8).
- **Ajout** : « ＋ Grille » est **dans la rangée du haut**, le seul endroit où l'on en ajoute ; la zone de rappel ne porte plus ni ajout de grille, ni suivi, ni marqueur de colonne. La détection part dès l'ajout et propose un cadre (ADR-0007) ; on ajuste les coins au doigt (poignées de 44 px), qui s'aimantent aux filets détectés dans un rayon de 24 px (`detectPage` rend la proposition **et** tous les filets, `snapToLines`). Rien trouvé : cadre au milieu de la page. « ↻ Chercher à nouveau » relance la recherche. Pendant l'ajout, la fenêtre du haut montre la page entière, les autres grilles en pointillés.
- **Dessin, une zone chacune** (retour QA du 10 déc.) : on gribouille **dans chaque fenêtre, à sa place** — ✏️ sur la grille (en haut) et ✏️ dans l'aperçu de la page (en bas). Un `Stroke` porte sa `zone` (`'zone'` ou `'notes'` ; absente = `'notes'`, pour les traits d'avant) : un trait du haut n'apparaît pas en bas, et inversement. Chaque fenêtre a son `useStrokes({ zone })` (annuler et tout effacer ne touchent que ses traits) ; la sauvegarde accepte `zone` sans changer de version (champ facultatif). Plus de « mode atelier » du dessin : la rangée des grilles ne porte plus de bouton ✏️.
- **Un gribouillis appartient à sa grille** (retour QA du 10 déc., 2ᵉ passe) : un trait de la fenêtre de la grille porte aussi le `gridId` de la grille où il a été tracé (champ facultatif, sauvegarde sans changement de version). Chaque grille ne voit, n'annule et n'efface que les siens, même quand deux grilles se touchent sur la même page. Un trait d'avant (sans `gridId`) va à la première grille de sa page, jamais à toutes. Retirer une grille laisse ses traits en stockage.
- **Quatre coins** : à la pose, chacun des quatre coins du cadre se déplace (poignée de 44 px, aimantée aux filets, flèches du clavier) ; un coin déplace ses deux côtés, `moveCorner` garde le cadre dans la page et ouvert.
- **Rang et colonne suivis** : deux éléments posés sur la page (pas des tracés du calque SVG) qui se **multiplient** à l'image (`mix-blend-mode: multiply`) : les filets et les cases du PDF dessous gardent leur noir, le rang n'est plus un aplat qui délave. Premier correctif d'un défaut vu sur téléphone (lignes blanches) dont la cause n'est pas confirmée sur un vrai patron.
- **Onglets de notes et menu ⋯** (retour QA du 10 déc., maquette `retours-qa-onglets-notes.html`) : l'aperçu du bas montre de vrais onglets (`role="tablist"`/`tab`, un seul tabulable, flèches/Début/Fin) : l'ouvert est blanc et plus haut, avec un liseré de couleur, les autres sont grisés. Une rangée « PDF » (liseré orange) apparaît dès qu'il y a plusieurs PDF, au-dessus de la rangée « Notes » (la page et les captures du PDF ouvert, liseré vert). Un bouton ⋯ de 44 px à droite des onglets ouvre un menu : nouvelle note, renommer, supprimer (deux touchers), ajouter un PDF, dessiner, taille de l'aperçu ; il remplace les boutons « ＋ PDF », « ✏️ », « ＋ Zone » et « ⇕ ». Ajouter un PDF n'a jamais effacé l'ancien : il s'ouvre en plus des autres ; un message le dit (« X » ajouté, « Y » et ses notes sont toujours là). La hauteur de l'aperçu reste celle d'avant (le suivi tient sans scroll à 375×667), la rangée des PDF en ajoute une.
- **Changer de grille d'un toucher** : toucher une grille non suivie la suit tout de suite, sans confirmation ; toucher la grille suivie ouvre sa fiche (renommer, régler le cadre, retirer en deux appuis).
- **La fenêtre de la grille garde son PDF** (`useDocumentHandle`) : elle ouvre le PDF de sa grille pour elle-même, quel que soit celui des notes. Importer un PDF en plus ne l'efface plus.
- **Pose d'une grille** : seule la grille en cours de pose est montrée (ni pointillés, ni noms des autres).
- **Nombres des suites** : leur taille suit celle de la case (unités de conteneur CSS : hauteur d'un rang, largeur de la suite), pas celle de l'écran ; ils restent dans leur case à tout zoom.
- **Compteurs** : tous ont « − » (ADR-0006) ; un compteur lié au rang ou à une règle recule en décalant son rang de départ.
- **Marqueur de colonne** : une poignée glissable au doigt (`columnAtX`), la vue (`panToInclude`) suit le trait quand on avance zoomé ; la barre ◀ ▶ reste.
- **Marqueurs magiques** : ils colorent n'importe quelle grille du patron (sélecteur de grille), jamais hors grille.
- **PDF : pincement seul**, plus de boutons −/＋ de zoom (ils gênaient le placement des coins) ; la grille de démonstration les garde.
- **« Importer… »** accepte un PDF (rejoint le patron) ou une sauvegarde JSON ; les sections du nouveau projet sont expliquées à l'écran.
- **Coloriage 🪄 sur le PDF** : on ne reconnaît pas les symboles, les cases se colorent donc **à la main, une par une**, dans une palette fermée (`MARK_COLORS`) ; `marks` associe `"rang,colonne"` à une couleur ; les suites de plus de 3 (`markRuns`, même règle que ADR-0009) portent leur nombre, que `showRunCounts` affiche ou cache. Les marques suivent le projet (sauvegarde, export). La grille de démonstration garde ses marqueurs magiques inchangés.
- **Lignes de la grille, une à une** (retour QA du 10 déc., point 8) : une `PageGrid` peut porter `columnCuts` / `rowCuts` (facultatifs) — les `N − 1` lignes de séparation, croissantes, en fractions du cadre (0 = bord gauche ou haut). Absentes : cases à intervalles égaux, comme avant. Les cases (`columnBand`, `rowBand`, `cellAt`, `columnAtX`) les suivent, donc le surlignage, les cases colorées et les nombres aussi. Au réglage, on choisit **une ligne à la fois** (Colonnes ou Rangs, ◀ ▶, poignée de 44 px qui s'aimante aux filets du PDF) et on la déplace, on **coupe une case en deux** (« ＋ Colonne ici ») ou on **retire la ligne** (fusion de deux cases) ; `addLine` / `removeLine` décalent les cases colorées avec les cases, et les autres lignes ne bougent pas. Changer le nombre avec − ＋ remet les lignes d'équerre. La sauvegarde accepte les deux champs sans changer de version (validité = celle du domaine).
- **Détection** : la suite de filets réguliers retrouve **un filet manquant** (caché sous un aplat, trop pâle) et, quand les filets réels s'écartent de plus d'un dixième de case d'une grille régulière, la proposition porte leurs positions (`columnCuts` / `rowCuts`) au lieu de supposer des cases égales. Toujours une proposition à valider.
- **Cases semblables** (🪄, point 2) : on touche une case (elle se colore, comme avant, et devient la case modèle), puis « Reconnaître les cases semblables » compare l'**image du PDF** case par case, hors ligne (`cellSignatures`, `similarCells` : une case pleine se compare par la couleur, une case à symbole par son dessin en 6 × 6 blocs). Le résultat est une **proposition** surlignée (jamais colorée d'elle-même, ADR-0007) : curseur de tolérance (plus strict ↔ plus large), toucher une case l'ajoute ou la retire, « Colorier en … » valide en `marks` ordinaires (`paintGridMarks`). Les seuils n'ont pas été réglés sur un vrai patron : le curseur est la porte de sortie.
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
- Le PDF d'une grille suivie ne s'ouvre pas (absent du stockage, illisible) : la fenêtre le dit au lieu de rester vide.
- Les seuils de la détection (filet manquant, écart des lignes) et de la reconnaissance des cases semblables sont posés sur des dessins de test, pas sur un vrai patron : ils se règlent à la main (une ligne à la fois, curseur de tolérance), et se réajusteront sur un PDF réel au prochain retour.
- Deux PDF ouverts en même temps (celui de la grille et celui des notes, s'ils diffèrent) : un peu plus de mémoire sur un vieux téléphone.

## Addendum — retour QA du 11 décembre

- **Coins libres.** Les quatre coins du cadre se déplacent au pixel près : plus d'aimantation aux filets détectés (elle faisait avancer le coin par paliers de ~24 px, impossible de le poser pile sur le coin de la grille). On garde l'écart doigt ↔ coin à la saisie : le coin ne saute pas sous le doigt. L'aimantation reste pour la poignée d'une ligne seule, que l'on règle ensuite. Les flèches du clavier règlent toujours au pixel près.
- **Marqueurs qui ne cachent rien** (précisé au retour du 12 décembre). Le rang et la colonne suivis sont un voile très léger entouré d’un trait posé sur le quadrillage (`outline`, hors de la case) : avec des bords dans la case, une ligne de quelques pixels disparaissait. Le trait central de la colonne devient cet encadrement de toute la colonne. Plus de `mix-blend-mode`, soupçonné de faire disparaître des cases sur iOS Safari (non reproduit sur Chrome de bureau).
- **Cases colorées opaques** (12 décembre). La couleur remplace celle de la case, pour qu’une couleur claire couvre une case sombre ; le quadrillage est redessiné par un seul tracé autour des cases colorées. Les symboles et chiffres du PDF sous une case colorée sont cachés (le nombre des suites reste disponible).
- **Gribouillis au-dessus** (12 décembre) des cases colorées et des marqueurs, sous les poignées : leur couleur reste celle choisie. Le surligneur reste translucide par nature.
- **Détection.** Trois niveaux d'encre (filets sombres, gris, très pâles) : le niveau qui donne la plus riche grille l'emporte. Une bande d'encre bien plus épaisse que les filets (colonne ou rangs pleins sur le bord d'un diagramme) compte pour ses deux bords et non pour son milieu. Un trait mal placé est sauté sans couper la suite régulière. Seuil de longueur d'un filet abaissé à 10 % de la page. Reste une proposition à valider ou corriger (ADR-0007).
- **Couleur au choix** (12 décembre, maquette `docs/mockups/retours-qa-couleurs-ligne.html`). Une case porte n’importe quel code `#rrggbb` en minuscules, et rien d’autre (il est affiché tel quel en CSS et en SVG ; la sauvegarde le refuse sinon). Les cinq couleurs restent proposées ; « ＋ » ouvre le nuancier du téléphone ou la saisie du code. Le format de sauvegarde reste en v4 : une version plus ancienne de l’application refuserait une sauvegarde contenant une couleur au choix. La grille de démonstration (ADR-0009) garde ses couleurs nommées.
- **Ligne bleue à la demande** (12 décembre). La correction d’une ligne est repliée derrière « Corriger une ligne mal placée » ; la ligne et sa pastille ne se voient qu’ouverte, avec une légende qui dit à quoi elles servent.
