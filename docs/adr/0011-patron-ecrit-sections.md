# ADR-0011 : Patron écrit, sans grille : sections sur un seul compteur de rang

**Date** : 2026-12-04
**Status** : accepted
**Deciders** : Nicolas M.

## Context

Beaucoup de patrons n'ont aucune grille : le vrai patron d'essai (un pull en texte, 11 pages) décrit des parties (« Bas devant », « Corps », « Manche ») à tricoter rang par rang. Le suivi doit y fonctionner, le PDF y devient l'élément principal, et on doit pouvoir y griffonner (ADR-0003). Le moteur de compteurs (ADR-0006) suppose un rang, une colonne et un total de rangs.

## Decision

- Un projet a un champ optionnel `hasChart` ; `false` = patron écrit. **Absent = avec grille** : les projets existants ne sont pas migrés (`showsChart`).
- Un patron écrit a une liste de **sections** (`id`, `name`, `rows`). Le suivi garde **un seul rang pour tout le projet**, de 1 à la somme des rangs des sections (`createWrittenProject`) ; `totalStitches` vaut 1 pour rester dans les règles du moteur. Les sections ne servent qu'à dire où l'on en est (`locateSection` : « Corps · rang 12 sur 100 ») : rien à remettre à zéro d'une section à l'autre, rien à ajouter au moteur, les compteurs et rappels fonctionnent tels quels.
- Sans grille, l'écran de suivi n'affiche ni grille, ni colonne, ni marqueur de rang, ni marqueurs magiques : la zone du PDF prend la place libre (le bouton de taille disparaît).
- Plusieurs projets : liste (ouvrir, nouveau, supprimer en deux appuis avec son PDF, ses captures et ses gribouillis). Ouvrir un projet en fait le plus récent, donc celui que l'on retrouve au prochain démarrage. Le projet affiché ne se supprime pas.
- Création : un nom, un PDF facultatif (vérifié avant de créer quoi que ce soit), des sections avec leur nombre de rangs (entiers de 1 à 10 000, total compris).
- Modification (✎ dans l'en-tête, patron écrit seulement) : nom et sections, via `editWrittenProject`. Le rang suivi est un numéro sur tout le patron : il **ne bouge pas** quand on change les sections (insérer une section avant le rang en cours déplace donc la position affichée « dans la section »), sauf s'il dépasse le nouveau total, auquel cas il passe au dernier rang (la feuille le dit avant d'enregistrer). Les compteurs sont conservés. Seul le projet affiché se modifie : le suivi reste monté sous la liste des projets et écraserait une modification faite ailleurs.
- Le projet de démonstration a un **identifiant fixe** : la première lecture peut tourner deux fois de suite (StrictMode) et créait deux projets.

## Alternatives Considered

### Alternative 1 : un compteur de rang par section
- **Why not** : il faudrait gérer le passage d'une section à l'autre (remise à zéro, retour en arrière entre sections) dans le moteur, là où une erreur fait défaire du tricot.

### Alternative 2 : une grille « vide » pour les patrons écrits
- **Why not** : une grille factice prend la place du PDF, qui est tout ce dont on a besoin ; et elle obligerait à inventer des colonnes.

## Consequences

### Positive
- Aucun changement du moteur ni migration Dexie des projets ; export/import inchangés hors `sections`.
- Le même écran de suivi sert aux deux types de patron.

### Negative
- Un projet à grille ne se renomme pas encore (le nom n'apparaît que dans la liste).

### Risks
- Un patron écrit en répétitions (« tricoter jusqu'à 40 cm ») ne se compte pas en rangs : le nombre de rangs saisi est alors une estimation, et le compteur « manuel » reste l'outil adapté.
