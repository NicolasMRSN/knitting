# ADR-0005 : Synchronisation et sauvegarde sans iCloud natif

**Date** : 2026-12-03
**Status** : proposed
**Deciders** : Nicolas M.

## Context

La spec cite iCloud pour synchroniser l'état entre iPhone et iPad, et Dropbox pour récupérer des PDF. **Une PWA n'a pas d'accès à l'API iCloud/CloudKit des apps natives** sans passer par CloudKit JS (compte développeur Apple, schéma serveur). Le stockage local est par ailleurs purgeable sur iOS (ADR-0002).

## Decision

Niveaux de sync, du plus simple au plus ambitieux, derrière une interface `SyncProvider` :

1. **MVP : export/import JSON** (projets + patrons sans Blob, ou archive `.zip` avec PDF), via File System Access API quand dispo, sinon téléchargement/`<input type=file>`. Sur iOS, le fichier peut être enregistré dans iCloud Drive par l'utilisateur via la feuille de partage : on obtient une sauvegarde/restauration *sur iCloud*, sans API iCloud.
2. **Dropbox** : OAuth 2 **PKCE** (sans secret, faisable depuis le navigateur) pour importer des PDF et déposer des sauvegardes d'état.
3. **Plus tard** : sync automatique multi-appareils (CRDT type Yjs/Automerge ou backend), CloudKit JS seulement si le besoin est confirmé.

Résolution de conflits : par projet, dernier `updatedAt` gagnant pour les champs scalaires ; les compteurs fusionnent par **journal d'événements** (voir ADR-0006) plutôt que par valeur.

## Alternatives Considered

### Alternative 1 : CloudKit JS
- **Why not** : compte développeur Apple, couplage à un fournisseur, exclut Android.

### Alternative 2 : Backend maison + comptes
- **Why not** : coût d'hébergement, vie privée, hors MVP.

## Consequences

### Positive
- Aucune infrastructure obligatoire ; la sauvegarde manuelle règle la purge de stockage.

### Negative
- Pas de sync « magique » iPhone ↔ iPad au MVP.

### Risks
- Utilisateurs qui oublient d'exporter : rappel périodique et indicateur « dernière sauvegarde ».
