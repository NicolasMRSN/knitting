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

### Format de la sauvegarde JSON (livré)

- `knitting-backup` **v2** : `projects`, `documents` (métadonnées + octets du PDF en base64) et `clips` (captures de zone). Une **v1** (projets seuls) reste importable ; un fichier d'une version plus récente est refusé avec un message clair.
- Le fichier vient de l'extérieur : tout est validé (zod) **avant** d'écrire en base. Un PDF doit avoir un projet de la sauvegarde, un base64 lisible et l'en-tête `%PDF-` dans le premier Ko ; une capture doit viser un PDF de la sauvegarde, une page qui existe et une zone valide (règle du domaine, `createClip`). Un seul défaut refuse tout le fichier.
- Import = fusion qui n'ajoute que ce qui manque : l'existant l'emporte (projets : dernier `updatedAt` ; PDF et captures : jamais remplacés). Importer deux fois le même fichier ne change rien. Un identifiant de PDF ou de capture déjà pris **par un autre projet** (fichier retouché, collision) n'est jamais écrasé ni déplacé, et les captures du fichier ne s'accrochent pas au PDF local qui le porte (`hasDocument` / `hasClip`, revue de sécurité).
- Taille : plafond de 150 M de caractères (PDF en base64 : +33 %). Export et import se font en mémoire ; une archive `.zip` en flux n'est à envisager que si des patrons de plusieurs centaines de Mo deviennent courants.
- Limites connues : un PDF n'est vérifié que par son en-tête `%PDF-` (pas ouvert avec pdf.js à l'import : un PDF corrompu s'ajoute puis affiche « Impossible d'ouvrir ce PDF ») ; le pic mémoire d'un import approche plusieurs fois la taille du fichier ; un PDF supprimé localement revient si on réimporte une ancienne sauvegarde.
- Un PDF dont les octets manquent en base n'est pas exporté (ni ses captures), plutôt que de bloquer toute la sauvegarde.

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
