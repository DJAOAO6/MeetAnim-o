# Phase 5 : vérification finale (2026-12-16)

Base de test, version compilée de la branche `chantier-stabilite-ui` (commits bb3684d, e0a1d61, 89694b7, 8eb1d00 et celui-ci). Mêmes données qu'en phase 0 (noms longs, demande à 3 horaires, demande dans 35 jours, terminé, annulé), ajoutées puis supprimées. Captures « avant » : `phase0/` ; « après » : `phase5/`.

## Les 12 constats

| # | Avant | Après |
|---|---|---|
| 1 | Initiales tronquées « É. O / S. 6. » à 1440 px | Nom de l'animal et du client en entier, avatar d'espèce (p5-1440-1-ouverture) |
| 2 | Pastille d'expiration coupée à 1366 × 768 | Aucun bouton ni texte coupé à 1440, 1366, 1100, 820, 390 (relevé automatique) |
| 3 | Cloche → Luna : ligne à 2 169 px, filtre changé | Fiche ouverte, ligne au centre et entourée à 1440, 1366, 1100 ; fiche plein écran à 820 et 390 (p5-1440-5, p5-820-5) |
| 4 | « Voir les N demandes » : filtre, aucune sélection | Bloc « À traiter » déplié, toutes les demandes (p5-1440-8) |
| 5 | Panneau vide avec épingle (36 % de la largeur) | Pas de fiche avant un clic ; la liste prend toute la largeur |
| 6 | 390 px : bloc vide avant la liste | Première ligne en vue dès l'ouverture (p5-390-1) |
| 7 | 390 px : titre de la fiche à −514 px | Titre à 149 px, actions en bas toujours en vue (p5-390-2) |
| 8 | Ligne à 3 horaires sans nom | Nom, client, « 3 horaires proposés », « Choisir l'horaire » (p5-1440-3) |
| 9 | « Cette semaine » par défaut, Luna absente | Onglet À venir sans limite de date ; Luna (35 jours) dans le bloc |
| 10 | `capitalize`, placeholder coupé, « 14h00 », voiture, « de Élodie » | 0 `capitalize` dans la fenêtre, « Client ou animal », « 14:00 », maison, « d'Élodie » |
| 11 | Couleurs de statut différentes selon l'écran | `statusTone` partout : attente orange, confirmé vert, terminé gris, annulé rouge, expirée gris |
| 12 | Libellés éparpillés | `appointment-labels.ts` ; test unitaire qui interdit les anciens libellés |

Voir sur l'agenda (phase 4) : p5-1440-6-agenda (barre et carte entourée en vue, comme la maquette 5), p5-390-6-agenda (vue Jour, carte au centre).

## Vérifications

- `tsc`, `eslint` : propres. `npm run test:unit` : 423 réussis.
- E2E : les 9 `agenda-*.spec.ts` et les 18 specs touchées par le chantier 8, 148 réussis, 3 ignorés (conditions déjà présentes dans ces specs), 0 échec.
- Clavier (1440) : Fermer, À venir, Historique, recherche, Tous, Cabinet, Domicile, puis chaque ligne et ses boutons, dans l'ordre visuel ; Échap ferme la fiche puis la fenêtre ; focus visible sur chaque élément.
- Lecteur d'écran : chaque ligne s'annonce « animal, client, date heure, statut » (date ajoutée en phase 5 pour les lignes de la liste).
- Contraste : aucun texte de la fenêtre sous 4,5:1 (pastilles et bloc orange compris), mesuré dans le thème par défaut.

## Reste

- Téléphone, Voir sur l'agenda : la barre est au-dessus de la carte, à un défilement (le bandeau des demandes et la barre d'outils de l'agenda sont entre les deux). La maquette 9 les montre ensemble.
- Terminé ou annulé : la fiche n'a que « Reprendre un rendez-vous » et le menu ⋯ ; pas de « Modifier ».
- Agenda : le titre du mois (« décembre 2026 ») passe encore par `capitalize` CSS, hors fenêtre.
- `clients-map-grouping` (branches de l'araignée) échoue sur la branche, sans lien : le code de la carte n'a pas changé.

## Non vérifié

- Lecteur d'écran réel (NVDA, VoiceOver) : seulement les noms accessibles relevés par le navigateur.
- Contraste dans les trois autres thèmes.
- Rendez-vous introuvable depuis la fenêtre (id périmé) : testé par l'adresse `?rdv=`, pas depuis l'interface.
