# Phase 0 : rapport (2026-12-16)

Reproduction sur la base de test (version compilée de la branche `chantier-stabilite-ui`), avec 7 rendez-vous ajoutés puis supprimés : demandes demain, après-demain, dans 35 jours, demande à 3 horaires, confirmé, terminé, annulé, noms longs et à voyelle. Captures dans `phase0/`. Relevé ligne à ligne : `phase0-releve-statique.md`.

Le code a bougé depuis `c170052` : la carte de l'accueil n'a plus « Accepter » ni « Répondre » (chantier 4.1, commit 952e6be).

## Les 12 constats

| # | Verdict | Preuve |
|---|---|---|
| 1 | Confirmé | 1440 px : « É. O / S. 6. », « O O / T. 6. » (p0-01) |
| 2 | En partie | 1366 × 768 : les boutons ne sont pas coupés avec ces données ; la pastille « expire d'un instant à l'autre » l'est (p0-01, p0-02) |
| 3 | Confirmé | Cloche → Luna : fiche ouverte, filtre passé à « Toutes les dates », ligne de Luna à 2 169 px pour un écran de 900 (p0-03b) |
| 4 | Confirmé | « Voir les N demandes » : filtre « En attente », aucune sélection (p0-04) |
| 5 | Confirmé | Panneau vide avec épingle, environ 36 % de la largeur (p0-01) |
| 6 | Confirmé | 390 px : bloc vide avant la liste (p0-07a) ; à 1024 px le panneau reste à droite |
| 7 | Confirmé | 390 px : après avoir touché « Macaire », le titre de la fiche est à −514 px (p0-07b) |
| 8 | Confirmé | Ligne à 3 horaires sans nom à 1440 px ; « S… M… » + « 3 horaires » à 390 px |
| 9 | Confirmé | Filtre « Cette semaine » par défaut ; Luna (dans 35 jours) absente |
| 10 | Confirmé | `capitalize` CSS (« 14 Décembre ») ; placeholder « Rechercher un client, un animal ou une prestation… » coupé (358 px) ; « 14h00 » sur l'accueil ; voiture pour le domicile (l'agenda : `Home`, c'est-à-dire la maison) ; « de ${nom} » : une quarantaine d'occurrences dans l'interface |
| 11 | Confirmé | `statusStyles` : annulé gris (`border-soft` / `muted`), confirmé fond `soft` ; `statusTone` : annulé rouge, confirmé fond `positive-soft` |
| 12 | Confirmé | Voir le relevé statique, fichier et ligne pour chaque endroit |

## Trouvé en plus

- **Téléphone : aucune ouverture normale.** Les boutons flottants sont masqués sous 768 px ; la fenêtre ne s'ouvre que par une demande (cloche, accueil, chien, recherche).
- **Demande à plusieurs horaires expirée → « Annulé ».** Premier horaire à moins de 24 h : la demande passe seule à « Annulé » (heure barrée, pastille rouge), comme un rendez-vous annulé.
- **Demandes passées encore « En attente »** dans les données de test (8 et 9 décembre).
- **« Décaler » sert aussi de bouton de confirmation** quand on déplace un rendez-vous confirmé (glisser dans l'agenda, formulaire) : `week-planner.tsx:614`, `appointment-form.tsx:218`, `appointment-modal.tsx:197`.
- La fiche actuelle propose « Itinéraire » (domicile) et « Modifier le rendez-vous » plein ; absents des maquettes.

## Tests qui citent un libellé appelé à changer

`lot2-agenda` (Accepter, Refuser, Décaler, Consultation réalisée), `appointment-completion` (Consultation réalisée, Décaler), `appointment-modal` (Aucun rendez-vous sélectionné, Réinitialiser les filtres), `buttons-feedback` et `agenda-touch-drag` (Décaler, confirmation de déplacement), `request-slot-choice` (Accepter, Refuser), `lot1-tablette` (Accepter), `accueil` (14h00). Les « Annuler » des autres specs visent des toasts ou des fenêtres sans rapport.

## Maquettes et données réelles

- Durée : maquette « 1 h », données en minutes (« 60 min », « 90 min »).
- « Espèce · client » : espèce parfois vide, et demandes sans animal (seul le client est connu).
- « Appeler » : un client sans téléphone n'a pas de bouton.
- « Message du client » : aujourd'hui le champ `notes`, qui sert aussi aux notes du praticien.
- Expiration : « expire dans 17 h » dans la maquette ; le texte réel peut être « expire d'un instant à l'autre ».
- Fiche à plusieurs horaires : « Confirmer jeudi 17 à 08:00 » dans la maquette, « Retenir cet horaire » dans `RequestSlotChoices` (gardé, comme demandé).

## Questions

1. Téléphone : quel accès à la fenêtre sans demande (menu, en-tête de l'agenda) ?
2. Demandes expirées : « Annulé » rouge dans l'Historique, ou un statut affiché « Expirée » (gris) ?
3. Demandes dont la date est passée et toujours « En attente » : dans « À traiter » ou dans l'Historique ?
4. La confirmation de déplacement (glisser dans l'agenda) devient-elle « Déplacer » ?
5. `deNom` : seulement la gestion des RDV, la cloche et l'accueil, ou aussi Relances et fiche animal (≈ 15 occurrences de plus) ?
6. « Itinéraire » (domicile) : le garder dans la fiche ou le mettre dans le menu « ⋯ » ?
7. « Message du client » = `notes` : d'accord pour l'afficher ainsi, sachant que le praticien peut aussi y écrire ?

## Décisions de Loïc (2026-12-16)

1. Téléphone : un bouton flottant « Gestion des rendez-vous », comme sur ordinateur (phase 2).
2. Demande expirée : « Expirée », en gris. Sans migration : l'expiration est lue dans le journal d'audit (`expired: true`), limité au compte.
3. Demande passée encore en attente : dans « À traiter ».
4. Confirmation d'un déplacement : « Déplacer ».
5. « d'Andoche » partout dans l'interface (Relances et fiche animal compris), jamais dans les e-mails.
6. « Itinéraire » reste dans la fiche.
7. « Message du client » = champ `notes` : d'accord.
