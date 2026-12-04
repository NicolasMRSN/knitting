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

- `knitting-backup` **v3** : `projects` (avec, pour un patron écrit, `hasChart: false` et ses `sections`), `documents` (métadonnées + octets du PDF en base64), `clips` (captures de zone) et `strokes` (gribouillis, ADR-0003). Les **v1** (projets seuls) et **v2** (sans gribouillis) restent importables ; un fichier d'une version plus récente est refusé avec un message clair. Une section de projet doit avoir un identifiant unique et leur total doit égaler `totalRows` : sinon le fichier est refusé plutôt que de produire un suivi incohérent.
- Le fichier vient de l'extérieur : tout est validé (zod) **avant** d'écrire en base. Un PDF doit avoir un projet de la sauvegarde, un base64 lisible et l'en-tête `%PDF-` dans le premier Ko ; une capture doit viser un PDF de la sauvegarde, une page qui existe et une zone valide (règle du domaine, `createClip`). Un seul défaut refuse tout le fichier.
- Import = fusion qui n'ajoute que ce qui manque : l'existant l'emporte (projets : dernier `updatedAt` ; PDF et captures : jamais remplacés). Importer deux fois le même fichier ne change rien. Un identifiant de PDF ou de capture déjà pris **par un autre projet** (fichier retouché, collision) n'est jamais écrasé ni déplacé, et les captures du fichier ne s'accrochent pas au PDF local qui le porte (`hasDocument` / `hasClip`, revue de sécurité).
- Limites contre les fichiers retouchés : 50 000 traits au plus, couleurs de repères en hexadécimal seulement (une valeur CSS `url(…)` déclencherait une requête réseau), au plus 10 000 rangs au total pour un patron écrit (`MAX_TOTAL_ROWS`, même valeur à la création et à la lecture : on ne crée pas un projet que la sauvegarde refuserait).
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

## Implementation notes

- **Couche Dropbox (2026-12-04)** : `SyncProvider` (`list`, `upload`, `download`) et `SyncError` sont déclarés dans `src/domain/sync/` ; les noms de fichier sont contrôlés (`checkRemoteName`). `src/features/dropbox/` implémente OAuth 2 PKCE (challenge S256, contrôle de `state`, jeton de rafraîchissement, un seul rafraîchissement à la fois) et le fournisseur Dropbox (liste paginée, dépôt avec remplacement, téléchargement). Aucune clé d'application n'est versionnée.
- **Écran Dropbox (maquette `docs/mockups/ravelry-dropbox.html`)** : « Sauvegarde Dropbox » dans « Mes projets » (`src/features/dropbox/DropboxScreen.tsx`), uniquement si `VITE_DROPBOX_APP_KEY` est renseignée (clé publique : PKCE, aucun secret) ; grisé hors ligne. Rien n'est automatique : « Sauvegarder maintenant » dépose `knitting-sauvegarde-AAAA-MM-JJ.json` dans le dossier de l'application, « Restaurer » fusionne sans rien supprimer (le plus récent gagne, comme l'import manuel), « Ajouter au projet » importe un PDF du dossier dans le projet ouvert. Un rappel s'affiche après 14 jours sans sauvegarde (`needsBackupReminder`, date gardée sur l'appareil). Création et restauration de la sauvegarde sont partagées avec l'export/import manuel (`src/features/backup/backupService.ts`). Le retour d'autorisation est traité au démarrage (`useDropboxReturn`) ; l'URL de retour est `origin + BASE_URL` et doit être déclarée dans l'application Dropbox.
- **À faire** : créer l'application Dropbox (dossier d'application), déclarer l'URL de retour, tester sur un iPhone (le retour d'autorisation d'une PWA installée peut sortir du mode autonome) ; l'écran ne transmet pas encore le tap en attente du suivi à la sauvegarde.
- La sauvegarde JSON manuelle reste le filet de sécurité principal.
