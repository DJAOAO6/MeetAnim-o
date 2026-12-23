# Contrat visuel de 1002 Pattes

Référence de la refonte à partir du lot 1 (validé par Loïc le 7 décembre 2026, maquette « Lot 1 : menu tablette et boutons flottants »). Ce qui est écrit ici s'applique à tout écran refait ; un écart demande une raison et l'accord de Loïc.

Les valeurs vivent dans le code, pas ici : `src/app/globals.css` (variables `--theme-*` et `--color-animeo-*`), `src/data/dashboard-theme.ts` (quatre palettes), `src/components/ui/` (composants). Ce document dit **comment s'en servir**.

## 1. Principes

- **Sobre et lisible avant tout.** Une page se comprend en un regard : un titre, une action principale, le contenu. Pas de collection de cartes pour remplir.
- **Pas d'effet « fait par IA ».** Ni dégradé décoratif, ni carte à liseré coloré à gauche, ni émoji, ni ombre lourde, ni texte en capitales espacées.
- **Les noms à côté des icônes.** Une icône seule n'est admise que si son sens est universel (flèches, fermer, recherche, cloche) et qu'elle a un intitulé en infobulle et pour les lecteurs d'écran. Le menu n'est jamais réduit à des icônes seules sur tablette (décision du 7 décembre).
- **Rien ne recouvre un contenu.** Un élément fixe (bouton flottant, barre d'enregistrement, en-tête collant) a sa place réservée.
- **Les fonctionnalités restent.** Une refonte change la présentation, jamais les droits, le cloisonnement ou les données.

## 2. Couleurs

- Toujours les variables du thème (`bg-animeo-surface`, `text-animeo-muted`, `border-animeo-border`, `var(--theme-sidebar-*)`…), jamais une couleur écrite en dur dans un composant : les quatre palettes, le mode sombre et les couleurs personnalisées doivent suivre.
- **Une seule couleur pleine par écran** pour l'action principale (`bg-animeo`, la terre cuite du logo dans Ardoise). Les autres boutons sont en contour.
- Sens réservés : `animeo-warning` = en attente ; `animeo-danger` = supprimer, refuser, erreur ; `animeo-positive` = confirmé ; `animeo-home` = domicile ; `animeo-tour` = tournée.
- Contraste : 4,5:1 pour le texte (petits libellés gris compris), 3:1 pour les bordures de champs et les icônes seules. Un état ne se lit jamais à la seule couleur : point, mot ou icône en plus.

## 3. Typographie

- Inter partout dans l'espace professionnel (`--font-inter`). Les graisses du thème sont décalées : `font-bold` = 500, `font-extrabold`/`font-black` = 600.
- Échelle : titre de page 24 px (`text-2xl`), titre de bloc 15–16 px semi-gras, texte 14 px, texte secondaire 12,5–13 px, nom sous une icône du menu 11 px (minimum absolu).
- Chiffres alignés (`tabular-nums`) pour les heures, montants et compteurs.

## 4. Formes et espacements

- Rayons fins : 8 px pour les cartes (`--theme-card-radius`), 6–8 px pour les boutons et champs, cercle seulement pour les avatars et les boutons flottants.
- **Exceptions au doigt** (maquettes validées le 22 décembre) : barre du bas en pilule de 70 px ; « + » de 60 px au rayon 20, ses actions en pilules de 56 px ; feuilles du bas au rayon 28 ; tuiles de « Plus » au rayon 20 ; blocs de rendez-vous de l'agenda au rayon 12 (lot 2). Rien d'autre ne s'arrondit, et l'ordinateur garde ses rayons.
- Bordure 1 px `animeo-border` plutôt qu'une ombre. L'ombre est réservée à ce qui flotte : menus, fenêtres, boutons flottants, menu de tablette déployé.
- Grille de 4 px. Entre blocs d'une page : 20–24 px. Marges de page : 16 px (téléphone), 24–28 px (tablette), 40 px (ordinateur).
- Cible tactile de 44 px au moins, sur toutes les largeurs.

## 5. Largeurs et navigation

| Largeur | Menu | Contenu |
|---|---|---|
| moins de 768 px (téléphone) | barre du bas en pilule (12 px des bords, 16 px du bas) : Accueil, Agenda, Clients, Secteurs, Plus ; « Plus » ouvre une feuille de tuiles | une colonne |
| 768 à 1279 px (tablette, petit portable), **et au-delà au doigt** | **colonne de 88 px : icône + nom court** ; le bouton du haut ouvre le menu complet de 260 px **par-dessus** la page, avec un voile (Échap, voile ou page choisie le referment) | `100vw − 88 px` |
| 1280 px et plus, à la souris (ordinateur) | réglage de Loïc : déplié 260 px ou réduit 76 px, dépliage au survol | le reste |

- La largeur de la colonne de tablette est imposée par `globals.css` (`TABLET_RAIL`) et lue par `sidebar-provider.tsx` (`TABLET_QUERY`) : les deux bornes changent ensemble.
- **Tablette = doigt, ordinateur = souris** (décision du 22 décembre) : un écran tactile sans souris garde la version tablette quelle que soit sa largeur. Les classes `xl:`, `2xl:` et `max-xl:` en tiennent compte d'elles-mêmes, `handheld:` vise le téléphone et tout écran au doigt (variantes déclarées en tête de `globals.css`). `max-xl:` passe après `sm:`, `md:` et `lg:` : pour une valeur qui ne vaut que jusqu'à l'un d'eux, écrire `sm:max-xl:` ou la valeur de base.
- Sans Secteurs (module fermé ou droit absent), Relances prend la quatrième place de la barre du bas et quitte « Plus ». Une page absente de la barre marque « Plus ».
- Ce qui se pose au-dessus de la barre du bas lit `--bottom-nav-top` (zéro dès 768 px), jamais une hauteur recopiée.
- Clavier à l'écran : ni barre du bas ni « + » (`data-keyboard`, handheld-runtime.tsx).
- Nom court sous l'icône : champ `shortLabel` de `src/data/navigation.ts`, 12 caractères au plus ; le nom complet reste annoncé aux lecteurs d'écran.
- Les barres d'outils se règlent sur la **largeur du contenu** (requêtes de conteneur `@container`), pas sur celle de l'écran.

## 6. Superposition (z-index)

Le contenu des pages vit dans `<main class="isolate">` : rien de ce qu'il contient ne passe au-dessus d'un élément fixe du cadre.

| Niveau | Élément |
|---|---|
| contenu ≤ 32 | en-tête collant de l'agenda (32), barres de sélection collantes (30) |
| 35 | menus d'action (dans `main`), chien de notification |
| 40 | boutons flottants, barre latérale fixe, barre du bas du téléphone |
| 55 / 60 | voile et menu complet de la tablette |
| 50 et plus | fenêtres (`Modal`), panneaux, recherche plein écran |

## 7. Boutons flottants (A06)

### Un seul « + » (22 décembre)

Même place, même forme, même geste sur tout l'espace professionnel, téléphone et tablette (`dashboard-floating-actions.tsx`, jamais un second composant).

1. **Forme** : 60 px, rayon 20 ; à 16 px du bord et 16 px au-dessus de la barre du bas sur téléphone, à 24 px du coin sur tablette et ordinateur. Ouvert, il devient une croix ronde sous un voile de la couleur du fond. Ses actions apparaissent en fondu, d'un seul bloc et sans glissement : un texte qui bouge scintille à l'arrivée. Même règle pour les menus (`.anim-pop`) et la cloche.
2. **Actions** : quatre au plus, icône et nom, « Nouveau rendez-vous » toujours en bas, « Gestion des rendez-vous » toujours en haut. La page déclare les siennes avec `usePageActions` (page-actions.ts) : ce que le compte n'a pas le droit de faire n'est pas déclaré, donc pas affiché.
3. **Demandes** : leur nombre est sur le « + » fermé et sur « Gestion des rendez-vous ».
4. **Pas de doublon** : l'action portée par le « + » quitte le haut de la page au doigt (`handheld:hidden`), sauf dans un état vide. Gardé tel quel : « RDV » en tête de la fiche client.
5. **Fermeture** : un appui ailleurs, Échap ou le retour du téléphone.
6. **Absent** des Statistiques (chiffres alignés à droite), des Paramètres, du compte, de l'aide, de l'administration et du premier réglage ; effacé quand une fenêtre, un menu, une sélection, le clavier ou la liste de la carte dépliée est là. La fin de page lui réserve sa place (`data-page-content`).

### À la souris : le même « + » (23 décembre)

Demande de Loïc : mêmes boutons et mêmes fonctions partout. Le « + » a remplacé la pile de deux boutons des 3 et 7 décembre, à 24 px du coin.

1. Les actions du haut de page restent à la souris (« Nouveau client », « Planifier une intervention »…) : la règle 4 ne vaut qu'au doigt.
2. Présent aussi sur les Statistiques et Secteurs. Absent des mêmes réglages qu'au doigt.
3. Fenêtre de Secteurs entre 768 et 1023 px : la barre du bas ne garde que « Voir la carte », à gauche du « + ».
4. Agenda : les demandes sont un bouton blanc « Demandes à traiter » avec leur nombre, sur la ligne du titre ; plus de bande de couleur en pleine largeur.

## 7 bis. Règles de cohérence au doigt (validées le 22 décembre)

1. Une action principale, un seul endroit : hors du « + », une page garde au plus un bouton plein.
2. Une seule annonce des demandes par écran (cloche, bandeau et accueil : lot 2).
3. Feuille du bas = consulter ou choisir ; plein écran = saisir ; page = ce que le retour doit retrouver ; petite fenêtre centrée = confirmer.
4. Retour en haut à gauche ; un écran de saisie se ferme en haut à droite ; une feuille, par le voile, sa poignée, sa croix ou le retour. « Enregistrer » en bas, sur toute la largeur.
5. Le fréquent sous le pouce, le rare dans « ⋯ » ; suppression et envoi à un client toujours confirmés.
6. Toutes les listes pareilles : recherche et filtres, lignes d'au moins 64 px, entièrement cliquables.
7. Tous les états : chargement, vide, erreur, hors connexion.
8. La tablette montre plus, pas plus gros : colonne de menu, liste et détail côte à côte dès 700 px de contenu.
9. Tactile sans souris dès 768 px : tablette. Avec une souris : rien ne change.

**Le retour du téléphone** ferme d'abord ce qui est ouvert (`lib/overlay-history.ts`, déjà dans `useModalFocusTrap`) ; une saisie commencée pose sa question. Aucun geste sans bouton équivalent, pas de pincement, et la barre du bas ne rétrécit pas au défilement.

## 7 bis-2. Agenda sur ordinateur (maquette validée le 23 décembre)

Même dessin que la tablette ; les fonctions ne changent pas.

1. **Deux lignes** : titre, « Demandes à traiter » et « Nouveau rendez-vous » ; puis période, vues avec icônes et Affichage. Pas de « ? » : les boutons de vue gardent la même place partout.
2. **Grille** sans cadre, ligne ni hachure : cases blanches au rayon 10 pour les heures ouvertes, fond de page pour les heures fermées, aujourd'hui dans un rond.
3. **Rendez-vous** en couleur pleine ; demandes en clair avec pointillés ; créneau bloqué gris avec filet à gauche.
4. **Filtre et légende** dans Affichage (Jour, Semaine) ; un point sur le bouton signale un filtre actif. Le Mois garde sa ligne de légende.
5. **Heure actuelle** : `--theme-heading`, foncée en clair et blanche en sombre (`bg-animeo-dark` serait invisible en sombre).
6. **Colonne de droite** : mêmes blocs blancs sans trait ; calendrier toujours là, « Prochain rendez-vous » et « Intervention du jour » seulement s’il y en a.
7. **Mois** : la case ouvre la journée, l’étiquette d’un rendez-vous ouvre ce rendez-vous (au doigt, toute la case ouvre la journée).
8. **Année** : l'intensité des jours est une teinte d'orange, chiffres foncés sauf sur la teinte pleine. Mois en cours : fond teinté, cadre et nom en couleur pleine ; mois ouvert en vue Mois : cadre seul.
9. **Affichage** reste actif dans les quatre vues ; en Mois et Année, « Grille » précise qu’elle concerne Jour et Semaine.

## 7 bis-3. Fiche d'un rendez-vous (maquette validée le 23 décembre)

Même dessin dans l'agenda sur ordinateur et dans la gestion des rendez-vous. Pièces communes : `appointment-card-parts.tsx`. Chaque genre de geste a sa forme, pour ne pas se perdre entre des boutons identiques.

1. **Date et heure** en grand, dans la couleur du rendez-vous sur l'agenda ; demande en clair avec pointillés ; annulé en gris barré.
2. **Raccourcis** (Appeler, Itinéraire, Fiche client ou Voir sur l'agenda) : tuiles teintées, icône au-dessus du mot.
3. **Lieu** : petit plan fixe quand la position est connue, adresse et « Voir sur la carte » dessous. Jamais la position du client si le rendez-vous est à une autre adresse.
4. **Aller vers une fiche**, dans la gestion : une ligne avec une flèche.
5. **Pied** : un seul bouton plein (terminer, accepter), les autres à contour (déplacer, modifier, proposer un autre horaire).
6. **Annuler, refuser** : toujours `CancelButton`, fond rouge clair et contour rouge, seul sur sa ligne, en dernier.

## 7 bis-4. Statistiques (maquette validée le 23 décembre)

1. **Trois onglets** (Activité, Clients, Animaux), même disposition sur tous les écrans. Onglet actif teinté (`Tabs`, `variant="soft"`), la couleur pleine reste aux graphiques.
2. **Période** aux flèches, par mois, trimestre, année ou dates au choix ; jamais au-delà de la période en cours. Prestation, espèce et lieu derrière « Filtres ».
3. **Blocs** blancs au rayon 10, sans trait. Chiffres clés sur une seule bande, sans icône.
4. **Graphiques** : une seule couleur. Plein = période affichée, clair = le reste, pointillés = rendez-vous à venir. Le domicile garde `--theme-home`. Pas d'anneau, pas de courbe : colonnes et barres.
5. **Un chiffre écrit** seulement sur le meilleur mois et le mois affiché ; les autres au survol, au clavier ou à l'appui.
6. **Phrases** : dire ce que le chiffre veut dire (« Mardi est votre jour le plus chargé »), et quoi attendre quand il n'y a encore rien.

## 7 ter. Agenda et accueil au doigt (lot 2, maquettes validées le 22 décembre)

Sous 768 px, ou écran tactile sans souris (`handheld:`). À la souris, rien ne change.

1. **Une seule barre** (`HandheldPageBar`, hauteur `--page-bar-h`) : elle remplace l'en-tête à logo, la barre d'outils et le bandeau des demandes. Agenda : ☰ vues et affichage, mois (ouvre le calendrier), recherche, aujourd'hui. Accueil : bonjour et date, recherche, cloche.
2. **Les demandes ne s'annoncent qu'une fois** : la pastille du « + ». La cloche au doigt ne les compte pas : elle porte un point s'il reste du non lu, jamais un nombre. À la souris, elle garde son nombre.
3. **Rendez-vous en couleur pleine**, texte blanc (`--place-*-solid`) ; une demande reste claire, bordée de tirets. Contraste d'au moins 4,5:1 dans les neuf thèmes, vérifié par `tests-unit/place-colors.test.ts`.
4. **Tourner la page** (`usePeriodSwipe`) : jour, semaine, mois et année ; la bande des jours avance d'une semaine. Les 24 px du bord sont au retour du téléphone, un geste en biais fait défiler. Équivalent : bande des jours, calendrier du mois.
5. **Tenir un rendez-vous** : le déplacer (la page défile aux bords, le jour voisin arrive après 0,7 s sur le côté) ou, relâché sur place, tirer sa poignée de durée. Toujours une confirmation. Équivalent : « Déplacer » et « Modifier ».
6. **La fiche est une feuille du bas** (`useBottomSheet`) : tirée vers le haut pour tout voir, vers le bas pour fermer. Trois boutons en tête : Appeler, Itinéraire (domicile) ou Fiche client (cabinet), Modifier.
7. **Accueil** : prochaine visite, demandes (2 sur téléphone, 3 sur tablette, « Accepter » avec confirmation), suite de la journée, relances. Les blocs équivalents de l'accueil sont masqués au doigt.

## 7 quater. Clients et fiches au doigt (lot 3)

1. **Liste** : titre et nombre dans la barre, recherche et filtres dessous, lignes d'au moins 68 px entièrement cliquables. « Sélectionner » et « Importer » dans le « ⋯ ».
2. **Fiche, dans l'ordre d'une visite** : Appeler et Itinéraire, animaux, dernière séance, animal, coordonnées, rappel, documents, séances. Le rendez-vous est dans le « + » ; « Modifier les coordonnées » en tête du « ⋯ ». Une action impossible (pas de téléphone, pas d'adresse) n'est pas affichée.
3. **Tablette : liste et fiche côte à côte.** La liste vit dans l'emplacement parallèle `clients/@liste` : elle garde sa recherche et son défilement d'une fiche à l'autre, et un seul retour ramène à la liste. Fiche ouverte directement : la liste n'est lue que si l'écran est une tablette (RGPD-08).
4. **Barre de retour** (`HandheldBackBar`) pour toute page ouverte depuis une autre.

## 7 quinquies. Demandes, secteurs et relances au doigt (lot 4)

1. **Relances** : barre avec le nombre et la période, recherche et filtres, lignes d'au moins 68 px. La ligne ouvre une feuille (`ReminderSheet`) avec les colonnes et les gestes du tableau ; « Relancer » reste sur la ligne. « Sélectionner » est dans le « ⋯ ».
2. **Gestion des rendez-vous** : « Nouveau rendez-vous » n'est que dans le « + ». Le lieu est dans les filtres au téléphone. Le retour du téléphone ferme la fiche, puis la fenêtre. Tablette : liste et fiche côte à côte.
3. **Secteurs** : au téléphone, la carte ou la liste, par le bouton de la barre ; la carte s'arrête au-dessus du « + ». Tablette : carte et liste toujours ensemble, l'une sur l'autre debout, côte à côte couchée.
4. Rien n'est coupé à 320 px : une heure passe à la ligne, elle ne finit jamais par « … ».

## 7 sexies. Paramètres, statistiques et carte au doigt (lot 5)

1. **Paramètres, compte, administration, aide** : la barre, puis la liste des sections, puis le contenu. L'ordre et les noms ne changent pas. « Enregistrer » prend toute la largeur au téléphone.
2. **Statistiques** : voir 7 bis-4 ; les graphiques tiennent dans la largeur, rien ne défile de côté. Sans réseau, les chiffres et leurs filtres restent, un message le dit.
3. **Carte au téléphone** : elle va jusqu'à la barre du bas ; panneau refermé = poignée et nombre de clients, le « + » à côté. Pas de bouton « Plein écran ». Filtres en feuille. Tablette : disposition inchangée.
4. **Mon compte** : cinq connexions, sur tous les écrans, le reste derrière « Voir les … connexions ».
5. `main` coupe ce qui dépasse : une grille sans `grid-cols-1` peut donc tronquer un montant sans faire défiler la page. À vérifier élément par élément (`cutElements`, tests/lot5-doigt.spec.ts).
6. **Chargement** : `HandheldLoading` montre tout de suite la barre de la page attendue. Une page au doigt qui gagne ou change sa barre y est ajoutée (`pageAt`), sinon l'ancien en-tête à logo réapparaît.
7. **Plans de la carte** : boutons à 500, panneau à 510, dans le cadre de la carte ; recherche à 33, sous la barre de la page (34). Au téléphone, le nombre de clients n'est écrit qu'en haut du panneau ; déplié, il ajoute le nombre d'animaux.
8. **Application installée** : le manifeste (`appMetadata`) est posé sur la connexion et l'espace professionnel, jamais à la racine : un client qui installe la page de réservation arriverait sur la connexion. « Installer l'application » est dans « Plus » (téléphone) et dans le menu du compte (tablette), et disparaît une fois installée.
9. **« Ma journée » sans réseau** (`public/ma-journee.html`) : page autonome, aux couleurs du thème gardées avec la copie. L'heure de la copie est toujours en tête, rien ne s'y modifie. Un champ de plus se décide avec Loïc et s'ajoute dans `day-copy.ts`, jamais par une copie entière du rendez-vous.

## 8. États obligatoires

Chaque écran refait montre : chargement, vide (avec l'action pour en sortir), erreur (avec quoi faire), contenu long (noms à 40 caractères, 500 clients), droits limités (secrétariat, module fermé, sans Finances). Chaque contrôle montre : repos, survol, focus visible (contour 2 px), appui, désactivé, sélectionné.

## 9. Textes

Français simple, phrases courtes, verbes d'action sur les boutons (« Enregistrer », « Accepter la demande »). Une demande n'est pas un rendez-vous confirmé : toujours « demande » tant que le professionnel n'a pas accepté.

## 10. Preuve avant/après

Toute modification visible est comparée en captures Playwright, au minimum à 390, 820 (portrait), 1024, 1180 (tablette couchée) et 1440 px, en clair et en sombre, et le recouvrement est vérifié (aucun élément focalisé caché, aucun défilement horizontal hors grille et carte).

## 11. Page publique de réservation

Composition « couverture », décidée par Loïc le 15 décembre 2026. Le parcours de réservation lui-même ne change pas ; ces cinq règles valent pour tout ce qui l'entoure.

1. **Couverture visible aussi sur téléphone.** Condition maintenue : à 390 × 844, la première consultation est visible sans défiler.
2. **Fond crème par défaut** (`#faf5ed`) sur la page publique, au lieu du gris `#f2f3f4` ; une ancienne page en gris s'affiche en crème. L'espace professionnel garde son fond.
3. **Rayon de 18 px** pour les blocs autour du parcours (carte d'infos, étapes, « À propos ») ; le parcours garde ses 8 px.
4. **E-mail du professionnel toujours public** s'il est renseigné, sans bascule.
5. **Bricolage Grotesque pour le nom du professionnel seulement** ; tout le reste en Inter.

Mise en page commune à la page et à l'aperçu de l'éditeur (`booking-layout.tsx`), avec des requêtes de conteneur pour que l'aperçu se compose comme l'appareil simulé. Neuf thèmes au catalogue (`THEME_PRESETS`), ou des couleurs personnalisées.

## 12. E-mails

Mise en page décidée le 15 décembre 2026, validée par Loïc le 16 décembre. Tout passe par `src/lib/email/design.ts` ; les gabarits (`templates.ts`) n'assemblent que des blocs.

1. **Deux familles.** Les e-mails reçus par un client portent l'identité du professionnel : photo ronde, nom, métier, couleurs de sa page publiée (`emailIdentityOf`). Les e-mails pour le professionnel et ceux de la plateforme portent le logo 1002 Pattes et ses couleurs.
2. **Pas de bannière**, ni d'autre image que la photo (servie par `/reserver/<adresse>/photo`) et le logo. Photo absente ou bloquée : les initiales dans un rond teinté ; logo bloqué : « 1002 Pattes » en gras, dans sa couleur.
3. **Une seule action principale** (bouton plein) par e-mail ; « Appeler » est un bouton à contour, absent sans téléphone. « Voir l'itinéraire » seulement pour un rendez-vous au cabinet.
4. **Couleur principale trop claire** (contraste avec le blanc sous 4,5) : couleurs 1002 Pattes pour tout l'e-mail, jamais un bouton illisible.
5. **Construction sûre pour les messageries** : tableaux et styles en ligne ; ni SVG, ni `data:`, ni flex, ni grille, ni position. Tout texte venu d'un client ou d'un professionnel est échappé.
6. **Objets et textes.** Les objets décrivent l'événement sans tiret long, l'heure s'écrit « 14 h », le jour en minuscule au milieu d'une phrase. La relance : « Rappel : prévoir un rendez-vous de suivi, 6 mois depuis la dernière séance de Filou ». Le reste des textes n'a pas changé avec la refonte.

Aperçu sans envoi : `npm run emails:apercu` (ajouter `-- --captures` pour les captures à 640 et 360 px, avec et sans images), résultat dans `.claude/captures/emails/`. Tests : `tests-unit/email-design.test.ts`, `email-identity.test.ts`, `email-relance.test.ts`. Liste de vérification dans les messageries : `emails-recette-messageries.md`.

## 13. Gestion des rendez-vous

Fenêtre refaite au chantier 8 (maquettes `gestion-rdv/maquettes/1, 3, 4, 6, 8`). Code : `appointments-manager-modal.tsx`, `manager-rows.tsx`, `manager-view.ts` (règles, testées seules), `appointment-details-panel.tsx`.

1. **Taille** : `min(1344px, 100vw - 32px)` × `min(836px, 100dvh - 32px)`, plein écran sous 640 px (`Modal size="manager"`, seule exception aux trois largeurs).
2. **Barre** : À venir / Historique, recherche « Client ou animal », Tous / Cabinet / Domicile ; boutons à bascule (`aria-pressed`), pas de liste déroulante. Deux lignes sous 820 px ; le lieu disparaît sur téléphone.
3. **À traiter** : bloc orange clair (`warning-soft`), toutes les demandes en attente quelle que soit leur date, celles qui expirent d'abord. Trois visibles, le reste derrière « Voir les N autres demandes ». Formes courtes (« Accepter », « Refuser », « Agenda ») permises dans le bloc seulement, avec `aria-label` complet. Aucune demande : bandeau vert « Toutes les demandes sont traitées. ».
4. **Liste** : groupée par jour (« Aujourd’hui, mardi 15 décembre »), colonnes fixes heure / animal et client / prestation / lieu / statut / Agenda, lignes de 56 px. Les colonnes suivent la largeur de la liste (requêtes de conteneur), pas celle de l'écran. Annulé : heure barrée, pastille rouge.
5. **Fiche** : seulement après un clic. 400 px à droite ; sous 1100 px, à la place de la liste, avec « Retour à la liste ». Échap ferme la fiche, puis la fenêtre ; le focus revient sur la ligne.
6. **Mots et couleurs** : `appointment-labels.ts` et `statusTone`, nulle part ailleurs (en attente orange, confirmé vert, terminé gris, annulé rouge, expirée gris).
7. **Arriver sur un rendez-vous** : `openManager(id)` ouvre le bon onglet, la fiche, la ligne au centre et entourée (cloche, accueil, chien qui court, recherche).
8. **Voir sur l'agenda** : `/dashboard/agenda?rdv=<id>`. Semaine (jour sur téléphone) du rendez-vous, carte entourée sans clignoter, focus et `aria-current` ; barre en haut (`agenda-focus-bar.tsx`, région nommée) avec Retour à la liste et Ouvrir la fiche. Elle part au changement de période, de vue ou de rendez-vous. La barre reste en vue si l'heure et le nom de la carte se lisent dessous, sinon la carte vient au centre ; jamais une barre à moitié sous l'en-tête.

