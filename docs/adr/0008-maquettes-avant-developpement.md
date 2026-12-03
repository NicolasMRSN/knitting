# ADR-0008 : Maquettes HTML interactives avant chaque fonctionnalité UI

**Date** : 2026-12-03
**Status** : proposed
**Deciders** : Nicolas M.

## Context

L'ergonomie est critique : on tricote avec les mains occupées, souvent d'une seule main, parfois la nuit. Les erreurs de conception UI coûtent cher une fois codées (React + PDF + canvas).

## Decision

Toute fonctionnalité UI significative commence par une **maquette HTML autonome** (un fichier, sans build) dans `docs/mockups/`, ouverte avec le skill `ui-canvas` (« playground » : édition à la main, viewports mobile/desktop, chat, *Save and Finish*). On valide la maquette, puis on la porte dans le vrai composant avec les tokens du design system. Les fichiers `*.edited.html`, `*.edits.json` et `*.apply-*` ne sont pas versionnés (voir `.gitignore`).

Les maquettes servent aussi de **base de design tokens** (couleurs, espacements, tailles de tap ≥ 44 px) et de contrat d'accessibilité (contraste, focus, `prefers-reduced-motion`).

## Alternatives Considered

### Alternative 1 : Figma / outil externe
- **Why not** : hors dépôt, pas interactif sur le comportement (marqueur, compteurs).

### Alternative 2 : Coder directement en React
- **Why not** : itération plus lente, mauvais coût de changement.

## Consequences

### Positive
- Décisions visuelles prises avant le code ; maquettes versionnées et relisibles.

### Negative
- Risque de dérive maquette ↔ code : le code fait foi une fois la fonctionnalité livrée.
