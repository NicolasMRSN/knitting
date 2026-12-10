# ADR-0006 : Moteur de compteurs en logique pure, piloté par événements

**Date** : 2026-12-03
**Status** : proposed
**Deciders** : Nicolas M.

## Context

Le cœur métier regroupe : rang courant et colonne marquée, compteurs simples, **compteurs liés** (un tap incrémente plusieurs compteurs, dont une boucle : « rang dans le motif de 8 »), **compteurs de mise en forme** (« augmenter tous les 4 rangs, 10 fois » : pas + limite), **rappels « en même temps »** (`rang % 6 == 0`, N fois) et **rappels de répétition** (boucle externe). Une erreur ici fait défaire du tricot : cette logique doit être exacte et testée à fond.

Retour d'usage sur la maquette (2026-12-03) : **extraire ces règles d'un patron importé serait long et fragile** ; l'utilisateur préfère créer un compteur, lui donner un nom et dire « quand il monte ». Le modèle doit donc être **générique et configuré à la main**, sans analyse du patron.

## Decision

Le moteur vit dans `src/domain/counters/` : **fonctions pures et types immuables, sans React, sans IndexedDB, sans horloge cachée**.

- **Un seul type `Counter { id, name, kind, every?, times?, startRow }`**, créé en trois gestes dans l'UI (« ＋ Compteur » : nom + quand il monte) :
  - `manual` : +1 / −1 au tap ;
  - `follow` : avance avec « Rang suivant », en boucle si `every` est renseigné (motif de N rangs, compte des répétitions) ;
  - `rule` : rappel tous les `every` rangs, `times` fois (couvre à la fois la mise en forme et les « en même temps »).
- `startRow` = rang de création : un compteur créé en cours de tricot compte à partir de là.
- Pas de types distincts `ShapingRule` / `Reminder` / `RepeatBlock` : ce sont des `Counter` de `kind` `rule` ou `follow`. L'extraction automatique depuis le patron reste une **suggestion future** (pré-remplir des compteurs), jamais un prérequis.
- Une action utilisateur (`NEXT_ROW`, `PREV_ROW`, `SET_COLUMN`, `RESET`) produit un **événement** ; chaque compteur `follow`/`rule` calcule sa nouvelle valeur.
- `reduce(state, event) → { state, triggeredReminders[] }` ; les rappels sont **dérivés** de l'état (`nextTrigger(counter, currentRow)`), jamais stockés comme minuteurs.
- Annuler (`PREV_ROW`) doit être l'inverse exact de `NEXT_ROW` ; l'état conserve un **journal d'événements** compact pour l'annulation et la fusion de sync (ADR-0005).
- **« − » sur tous les compteurs** (retour QA du 10 déc.) : `DECREMENT` d'un compteur manuel retire 1 (jamais sous 0) ; sur un compteur lié au rang (`follow`) il décale `startRow` de 1 (valeur −1, ou une position de boucle en arrière) ; sur une règle (`rule`) il retire une répétition faite (`startRow` + `every`, les rangs de rappel ne bougent pas). Sans effet au départ, et `INCREMENT` reste réservé aux compteurs manuels.
- Les rappels s'affichent dans l'UI au bon rang (bandeau + vibration/son) ; les notifications push système ne sont pas requises, l'app est ouverte pendant qu'on tricote.

## Alternatives Considered

### Alternative 1 : État dans les composants React
- **Why not** : logique intestable et dupliquée.

### Alternative 2 : Rappels via timers/notifications planifiées
- **Why not** : le rang est un événement humain, pas temporel ; une règle `rang % n` est exacte et fonctionne hors ligne.

## Consequences

### Positive
- Tests unitaires exhaustifs (propriétés : `next` puis `prev` = identité, modulo, bornes de limite).
- Réutilisable côté serveur/CLI si besoin.

### Negative
- Un peu de cérémonie (événements, journal) pour de simples compteurs.

### Risks
- Cas limites : rang 0, répétition terminée, règles qui se chevauchent → couverts par tests de propriétés.
