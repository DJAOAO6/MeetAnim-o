# Phase 0 : relevé statique (2026-12-16, branche chantier-stabilite-ui)

Lecture seule, avant reproduction dans le navigateur.

## Même geste, noms différents (constat 12)

| Geste | Endroits |
|---|---|
| Accepter | `agenda/agenda-view.tsx:967` « Accepter » ; `dashboard/notifications-bell.tsx:275` « Accepter » ; `appointments/appointment-list.tsx:116` info-bulle « Accepter » ; `appointment-actions-menu.tsx:48`, `appointment-summary.tsx:126`, `appointments-context.tsx:261` « Accepter la demande » |
| Changer l'horaire d'une demande | `agenda-view.tsx:968` « Décaler » ; `appointment-list.tsx:120` info-bulle « Décaler » ; `appointment-summary.tsx:128` « Décaler » ; `appointment-actions-menu.tsx:49` « Proposer un autre horaire » ; confirmations « Décaler » : `agenda/week-planner.tsx:614`, `appointment-form.tsx:218`, `appointment-modal.tsx:197` |
| Déplacer un confirmé | `appointment-summary.tsx:141` « Déplacer » |
| Refuser | `agenda-view.tsx:969`, `notifications-bell.tsx:277`, `appointment-list.tsx:123` (info-bulle), `appointment-summary.tsx:129` « Refuser » ; `appointment-actions-menu.tsx:55`, `use-confirm-cancellation.ts:21`, `agenda-event-popover.tsx:123` « Refuser la demande » |
| Terminer | `appointment-details-panel.tsx:163`, `appointment-summary.tsx:136` « Consultation réalisée » ; `appointment-actions-menu.tsx:51` « Marquer comme terminé » |
| Annuler un confirmé | `appointment-summary.tsx:149` « Annuler » (aria « Annuler le rendez-vous ») ; ailleurs « Annuler le rendez-vous » |

« Répondre » / « Décaler… » / « Refuser… » de la carte de l'accueil : retirés par le chantier 4.1.

## Couleurs (constat 11)

`statusStyles` local dans `appointment-summary.tsx:15` ; `statusTone` dans `appointment-status.tsx:13`, utilisé par la liste, la fiche et le planning de l'accueil.

## Majuscules (constat 10)

`capitalize` dans : `appointment-details-panel.tsx`, `appointment-list.tsx`, `appointment-when-section.tsx`, `dashboard-activity-chart.tsx` (hors périmètre, graphique), `dashboard-requests-card.tsx` (fonction JS qui ne met que la première lettre).

## Icône domicile (constat 10)

`Car` : `appointment-details-panel.tsx:38`, `appointment-list.tsx:56`. Agenda : à vérifier pendant la reproduction.

## « 14h00 »

`dashboard-requests-card.tsx` `slotLabel` (`start.replace(":", "h")`) ; testé par `tests/accueil.spec.ts` (« · 14h00 · Cabinet ») : sélecteur à adapter en phase 1.
