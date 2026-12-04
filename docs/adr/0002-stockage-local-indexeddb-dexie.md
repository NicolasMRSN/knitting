# ADR-0002 : Stockage local-first dans IndexedDB (Dexie) et modèle Patron / Projet

**Date** : 2026-12-03
**Status** : proposed
**Deciders** : Nicolas M.

## Context

L'état d'un projet (rang, maille, compteurs, temps passé, annotations) doit survivre à des jours d'inactivité et fonctionner hors ligne. Les PDF peuvent peser plusieurs Mo. La spec impose : projets illimités, un même patron dans plusieurs projets, import incrémental de PDF (tricots mystères).

## Decision

Tout est stocké localement dans **IndexedDB via Dexie**. Modèle de données :

- `Pattern` : métadonnées + liste de `PatternDocument` (PDF en `Blob`, ajoutés au fil du temps pour les KAL). Immuable côté utilisateur.
- `Project` : instance d'un `Pattern` avec son propre état : `rowPointer`, `stitchPointer`, `counters[]`, `reminders[]`, `annotations[]`, `markers`, `timeSpentMs`, `notes`.
- `Chart` : grille détectée/calibrée d'un document (lignes, colonnes, légende, symboles).
- Séparation stricte : **définition (Pattern/Chart)** vs **exécution (Project)**, comme classe vs instance.

On demande `navigator.storage.persist()` au premier import de PDF.

## Alternatives Considered

### Alternative 1 : localStorage
- **Why not** : quota ~5 Mo, synchrone, pas de Blob.

### Alternative 2 : OPFS (Origin Private File System) pour les PDF + IndexedDB pour l'état
- **Pros** : meilleur pour gros fichiers.
- **Cons** : deux systèmes à synchroniser, support Safari inégal.
- **Why not** : prématuré ; les Blob IndexedDB suffisent. Réévaluer si les PDF dépassent la limite pratique.

### Alternative 3 : Backend + base serveur
- **Why not** : casse le hors-ligne et la vie privée ; hors périmètre d'un MVP open-source.

## Consequences

### Positive
- Fonctionne hors ligne, aucune dépendance serveur pour tricoter.
- Migrations de schéma versionnées par Dexie.

### Negative
- Stockage purgeable par le navigateur → export/import JSON obligatoire (ADR-0005).

### Risks
- Perte de données sur iOS : `persist()`, rappel d'export périodique, tests de migration.

## Implementation notes

- **Schéma v5 (2026-12-04)** : les octets des PDF vivent dans une table à part, `documentData` (`{ id, data }`), et non plus dans la ligne `documents`. Lister les PDF d'un projet ne charge donc plus leurs données ; l'ajout est transactionnel (octets puis métadonnées), pour ne jamais laisser une ligne sans fichier. La migration v4 → v5 déplace les octets une ligne à la fois et est testée avec `fake-indexeddb`.
- `Project.reading` (PDF, page, capture regardés) est enregistré dans le projet et validé par la sauvegarde JSON v3.
