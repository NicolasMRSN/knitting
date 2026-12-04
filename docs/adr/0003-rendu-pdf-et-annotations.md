# ADR-0003 : Rendu PDF avec pdf.js et couche d'annotation séparée

**Date** : 2026-12-03
**Status** : accepted (lecteur, captures de zone et gribouillis livrés)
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
- **L'export JSON contient les PDF** (sauvegarde v2, ADR-0005), en base64 : le fichier grossit d'un tiers du poids des PDF, mais une restauration (purge iOS, nouvel appareil) ne laisse plus à rajouter les patrons à la main.
- La page regardée et la taille du conteneur de notes sont de l'état d'écran, non persistés.

### Captures de zone (livrées)

- Une capture (`Clip`) est une **zone d'une page** en coordonnées normalisées (0–1), un nom et une date : **pas d'image stockée**. Elle est redessinée par pdf.js sur la seule zone (`render(page, scale, canvas, region)` : canvas de la taille de la zone, page décalée par une `transform`), donc nette à tout zoom et presque gratuite à stocker.
- « ＋ Zone » enregistre la zone **actuellement visible** ; depuis une capture, la nouvelle zone est exprimée par rapport à la page (`visibleRegion(frame, view, parent)`), jamais par rapport à la capture. Zone minimale : 2 % de la page (refusée, pas arrondie en silence).
- Les captures vivent dans la table Dexie `clips` (schéma **v3**, migration testée depuis v2) et sont gérées par `DocumentRepository` : supprimer un document supprime ses captures dans la même transaction. Elles sont dans l'export JSON avec leur PDF (sauvegarde v2, ADR-0005).
- Un second tap sur la capture active ouvre sa fiche : renommer, ou supprimer en deux taps. La page choisie au bandeau ramène à la page.

### Gribouillis (livrés)

- Un gribouillis (`Stroke`) est un **trait à main levée sur une page d'un PDF** : points en coordonnées normalisées (0–1) de la page, stylo ou surligneur, épaisseur (fin / moyen / épais) et couleur d'une **palette fermée** de cinq couleurs. Pas d'image : le trait est un tracé SVG par-dessus le canvas, net à tout zoom. Un patron écrit n'a pas de grille : c'est ce qui permet d'y entourer, souligner, noter une taille.
- Les points sont **éclaircis** à l'enregistrement (écart minimal d'un demi-millième de page, dernier point toujours gardé) et plafonnés à 2 000 par trait : un doigt produit des centaines de points par seconde.
- La couche SVG est dessinée dans le repère de la page, avec pour fenêtre la zone affichée : une **capture de zone montre aussi les gribouillis** de sa région. Elle ne capte aucun toucher ; tout passe par la surface de la vue, qui reste **un seul `transform`**.
- En mode dessin, **un doigt trace** (la page ne se déplace plus), **un deuxième doigt abandonne le trait et pince** pour zoomer, et les boutons −/＋ restent là (règle 6 : jamais un geste seul). Un geste interrompu par le système (`pointercancel`) ne laisse aucun trait.
- Outils : stylo, surligneur, **gomme au trait** (un appui ou un glissé efface les traits touchés, une seule fois par geste), annuler le dernier trait de la page, **tout effacer sur la page en deux appuis**. Les outils remplacent les pastilles du conteneur de notes tant qu'on dessine, qui s'agrandit.
- Écriture à chaque trait (règle 4) : le trait apparaît tout de suite et est retiré si le stockage refuse ; un effacement refusé laisse le trait à l'écran, avec un message.
- Table Dexie `strokes` (schéma **v4**, migration testée depuis v3). Supprimer un document supprime ses gribouillis dans la même transaction. Ils sont dans l'export JSON (sauvegarde v3, ADR-0005), et l'import n'ajoute que les traits manquants des documents connus.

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
