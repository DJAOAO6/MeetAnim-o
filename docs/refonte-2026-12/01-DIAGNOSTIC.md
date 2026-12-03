# Refonte 2026-12 — 1. Diagnostic

*3 décembre 2026. Logiciel local (`localhost:3000`, base `animeo_dev`), compte `praticien-test`, page de réservation de démonstration. Captures à 390 px (téléphone), 820 px (tablette) et 1440 px (ordinateur), rangées dans `.claude/captures/diagnostic/` (non versionné).*

Le badge « 1 Insight » visible sur les captures est l'outil de développement de Next, absent en production.

## Ce qui revient partout

| # | Constat | Où | Effet |
|---|---|---|---|
| G1 | Chaque page commence par « ESPACE PROFESSIONNEL », un grand titre et une phrase d'explication. | Toutes les pages | Sur téléphone, 150 à 200 px perdus avant le contenu. Sur la fiche client, le nom apparaît deux fois de suite. |
| G2 | Tout est dans une carte arrondie avec ombre, souvent avec une icône dans un carré pâle et un sur-titre en capitales. | Accueil, agenda, paramètres, réservation | C'est exactement le motif « gabarit » reproché à la réservation : il est aussi dans l'espace professionnel. Rien ne hiérarchise, tout pèse pareil. |
| G3 | Deux boutons flottants à droite recouvrent le contenu sur ordinateur. | Accueil (cachent « À accepter ou refuser » et « Voir l'agenda complet »), agenda (cachent « Prochain rendez-vous ») | Texte masqué, clics détournés. |
| G4 | En-tête d'ordinateur : date, recherche et cloche flottent en haut à droite, hors de l'alignement du titre. | Toutes les pages | Impression de désordre, d'éléments posés les uns à côté des autres. |
| G5 | Menu d'ordinateur : trois catégories en capitales (PLANNING, CLIENTÈLE, GESTION) fermées par défaut ; Paramètres et Mon compte cachés derrière le nom en bas. | Menu latéral | Il faut ouvrir une catégorie pour trouver l'Agenda, l'écran le plus utilisé. |

## Écran par écran

**Accueil.** Le planning du jour, ce que le praticien vient chercher, arrive à 750 px sur ordinateur et à 1 600 px sur téléphone. Avant lui : une bannière d'accueil illustrée avec une phrase de présentation, deux cartes « Ouvert aujourd'hui » et cinq compteurs souvent à zéro.
- Le graphique « Rendez-vous » affiche un axe faux (2, 2, 1, 1, 0).
- La carte de tournée affiche « CARTE SIMULÉE · AUCUNE DONNÉE MAPBOX », un message technique.

**Agenda, téléphone.** Environ 450 px de commandes avant la première heure : titre, phrase, flèches, date, sélecteur de vue, filtres, légende coupée (« En atte… »). Le mini-calendrier est répété sous la grille.

**Clients, téléphone.** Les filtres occupent tout le premier écran. Chaque client prend environ 370 px : la page fait 10 400 px pour 28 clients.

**Fiche client, téléphone.** Cinq boutons empilés (Nouveau rendez-vous, Modifier, Archiver, Exporter…) avant les animaux. « Archiver » et « Exporter » ont le même poids que l'action du quotidien.

**Paramètres.** L'onglet « Mon cabinet » est un seul formulaire de 4 300 px sur ordinateur et 5 700 px sur téléphone. Il mélange profil, mode d'exercice, lien de réservation, profil public, réseaux, informations pratiques et visibilité, avec deux boutons « Enregistrer » au milieu. Sur téléphone, seuls deux des cinq onglets sont visibles, sans indice qu'il y en a d'autres. Le dernier bloc, « Prestations », n'est qu'un renvoi vers une autre page.

## Page de réservation

Ce qui donne l'impression d'un gabarit :
- un en-tête en carte, avec un monogramme qui contient un second monogramme, et deux rangées d'étiquettes arrondies ;
- des prestations en grandes cartes avec photo ronde de banque d'images, dont la même photo de golden retriever trois fois ;
- une barre de progression avec une patte, des sur-titres en capitales, tout centré dans des cartes.

Les frictions :
- **le prix n'apparaît qu'après le choix de la prestation**, dans le bloc « Où ? », qui s'affiche sous les six cartes ; sur téléphone, il faut redescendre pour le voir ;
- le bouton « Continuer » n'est pas fixé en bas de l'écran ; il est pâle tant qu'il est inactif ;
- la question « Quelle consultation souhaitez-vous ? » est entourée d'un cadre orange au chargement (le focus est mis sur le titre et reste visible) ;
- sur téléphone, adresse, horaires et téléphone arrivent après tout le parcours, à 2 000 px.

## Ce qui va bien et sera gardé

- La palette chaude (terre cuite, crème, brun) : Loïc l'aime, elle est gardée telle quelle.
- La barre de navigation du bas sur téléphone (Accueil, Agenda, Clients, Tournées, Menu).
- Le parcours de réservation en quatre étapes : Loïc ne le remet pas en cause.
- Les couleurs par lieu dans l'agenda (cabinet, domicile, tournée).

## Suite

Trois pistes visuelles, toutes dans la palette actuelle, dessinées sur les mêmes écrans (réservation téléphone et ordinateur, accueil ordinateur, agenda téléphone). Loïc en choisit une ; elle devient le système de design de la version 1.
