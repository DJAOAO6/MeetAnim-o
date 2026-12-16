# Fenêtre « Gestion des rendez-vous » : refonte

Décision de Loïc du 15-16 décembre 2026. Maquettes validées : `docs/refonte-2026-12/gestion-rdv/maquettes/` (9 images) et `constats-avant.png` (les défauts constatés). Les deux fichiers `code/*.dc.html.txt` (source des maquettes) ont été envoyés dans la conversation du 2026-12-16 et ne sont pas enregistrés ici : utiles pour les textes et les espacements, pas du code à copier.

Ce prompt a été écrit en lisant le dépôt au commit `c170052`. Si le code a bougé depuis, le code fait foi : le dire en phase 0.

## Le but

1. Les demandes à traiter sont en haut, dans un bloc orange, quelle que soit leur date.
2. Un clic depuis la cloche, l'accueil ou le chien qui court ouvre la fenêtre sur cette demande, visible, surlignée, fiche ouverte.
3. La fiche ne s'ouvre que sur un clic dans la liste. Sans clic : liste pleine largeur.
4. Même mot pour même geste, même couleur pour même statut, dans tous les menus.
5. Chaque rendez-vous a un bouton « Voir sur l'agenda » qui ouvre l'agenda sur le bon jour, rendez-vous entouré.

## Ce qui ne bouge pas

- Le comportement des actions : accepter (avec son délai « Annuler » existant), refuser, annuler (avec `confirmCancellation`), marquer terminé, déplacer, modifier, dupliquer, client absent. Aucune boîte de confirmation ajoutée (celles des maquettes sont une illustration).
- `RequestSlotChoices` pour les demandes à plusieurs horaires (états « pris » / « passé », « Retenir cet horaire ») : garder le composant existant, la liste à boutons radio de la maquette est une simplification.
- `expiryNotice` / `useExpiryNotice` : « expire dans X h » seulement dans les dernières 24 h et pour les demandes à plusieurs horaires.
- Droits, multi-espace (`dbFor`), actions serveur, base. Aucune migration.
- Textes d'e-mail et de notification « de {animal} » : seule la forme « d'Andoche » change, jamais le sens.

## Méthode

- Une phase à la fois ; à la fin : `npx tsc --noEmit`, `npx eslint src tests --quiet`, tests cités, commit, compte rendu de dix lignes max, puis stop et attente de validation.
- Ni push, ni déploiement, aucune dépendance npm.
- Ne supprimer ni affaiblir aucun test. Libellé volontairement changé : adapter le sélecteur et le dire. Sinon c'est le code qui est faux.
- Aucun élément visible hors maquettes, sauf le menu « ⋯ » de la fiche (phase 2).
- Tester dans un vrai navigateur à 1440, 1366, 1100, 820 et 390 px : aucun texte coupé en milieu de mot, aucun bouton hors écran.

## Phase 0 : lecture, reproduction, rapport (aucune modification)

Lire `CLAUDE.md`, `docs/agents/CONTEXTE-1002-PATTES.md`, `DESIGN.md`, tout `src/components/appointments/` (manager-modal, filters, list, details-panel, actions-menu, summary, status, context, global-appointments-manager, request-slot-choices), `ui/modal.tsx`, et chaque appelant d'`openManager` : dashboard-requests-card, notifications-bell, dashboard-floating-actions, running-dog-notification, agenda-side-panel, agenda-view, header-search, tours/map-modes. Tests : appointment-requests-cancel, request-expiry, appointment-modal, running-dog-notification, helpers/floating-actions.

Reproduire sur la base de test, avec données variées, et confirmer ou infirmer avec capture :

1. 1440 px : noms des demandes réduits à une initiale.
2. 1366 px : « Décaler » et « Refuser » coupés.
3. Clic depuis cloche / accueil / chien : fiche ouverte mais liste en haut, demande hors écran.
4. « Voir les N demandes » n'sélectionne rien.
5. Panneau droit vide (épingle) ~38 % de la largeur.
6. Sous `lg`, panneau vide avant la liste (`order-first min-h-[18rem]`).
7. Téléphone : toucher une ligne ouvre la fiche plus haut, hors écran.
8. Demande à 3 horaires déborde et cache le nom de l'animal.
9. Demande en janvier invisible à l'ouverture (filtre « Cette semaine »).
10. Textes : « 16 Décembre » (`capitalize`), « de Andoche », « de Élodie », « 14h00 » vs « 14:00 », placeholder coupé, icône domicile voiture vs maison.
11. Couleurs : `statusStyles` vs `statusTone` divergent.
12. Mots : Accepter / Accepter la demande, Décaler / Déplacer / Proposer un autre horaire / Répondre, Consultation réalisée / Marquer comme terminé.

Rapport : confirmé / infirmé / trouvé en plus ; chaque endroit où une action change de nom (fichier:ligne) ; tests dépendant d'un libellé ; écarts maquettes / données réelles ; questions. Stop.

## Phase 1 : vocabulaire, couleurs, textes, icônes

`src/components/appointments/appointment-labels.ts`, utilisé partout (fenêtre, fiche, menu, appointment-summary, cloche, accueil) :

| Geste | Libellé |
|---|---|
| Demande : accepter | Accepter la demande |
| Demande : changer l'horaire | Proposer un autre horaire |
| Demande : refuser | Refuser la demande |
| Plusieurs horaires, ouvrir le choix | Choisir l'horaire |
| Confirmé : changer la date | Déplacer |
| Confirmé : modifier | Modifier |
| Confirmé : terminer | Marquer comme terminé |
| Confirmé : annuler | Annuler le rendez-vous |
| Autres | Dupliquer, Client absent — annuler, Fiche client, Fiche animal, Appeler, Voir sur l'agenda |

Disparaissent : Décaler, Répondre, Consultation réalisée, Accepter seul, Proposer un autre horaire pour un confirmé. Boutons à icône : `aria-label` complet avec le nom (« Accepter la demande d'Élodie »).

Couleurs : `statusTone` seule source (supprimer `statusStyles`). En attente orange, Confirmé vert, Terminé gris, Annulé rouge, via variables du thème.

Typographie : plus de `capitalize` sur les dates, `capitalizeFirst(text)` ; `deNom(name)` dans `src/lib/format.ts` (« d’Andoche », « d’Élodie », « de Macaire ») pour l'interface seulement ; heures « 14:00 », plage « 14:00 – 15:00 ».

Icônes : domicile `House`, cabinet `Building2` (vérifier l'agenda).

Tests unitaires : `deNom` (voyelle, h, accents, majuscules, vide, apostrophe typographique), `capitalizeFirst`, garde anciennes étiquettes absentes de `src/components/`. Playwright : adapter les sélecteurs, les lister. Commit, stop.

## Phase 2 : la fenêtre (maquettes 1, 3, 4, 6, 8)

- `Modal`, contenu `min(1344px, 100vw - 32px)` × `min(836px, 100dvh - 32px)`, plein écran sous 640 px.
- En-tête : titre, Nouveau rendez-vous (`openNewAppointment()`, sans doublon), fermer.
- Barre (deux lignes sous 820 px) : onglets À venir / Historique (`aria-pressed`), recherche placeholder « Client ou animal » avec `<label>` masquée, Tous / Cabinet / Domicile (`aria-pressed`). Plus de selects natifs, plus de « Cette semaine », plus de « Réinitialiser ».
- Bloc « À traiter » (onglet À venir) : orange clair, titre, pastille nombre, « demande(s) attend(ent) votre réponse ». Toutes les demandes en attente, sans filtre de date ; tri : celles qui expirent d'abord, puis date. Recherche et lieu s'appliquent. Ligne : avatar d'espèce, animal / client en entier, date et heure (ou « 3 horaires proposés » + expiration), prestation / lieu / durée, Accepter, Proposer un autre horaire, Refuser, Agenda (courts acceptés dans le bloc avec `aria-label` complet). ≤ 1100 px : seulement Accepter / Choisir l'horaire et Agenda. Plusieurs horaires : Choisir l'horaire ouvre la fiche avec `RequestSlotChoices` en haut. 3 visibles, reste derrière « Voir les N autres demandes » ; dépli automatique si la sélection est dans le reste. Aucune demande : bandeau vert « Toutes les demandes sont traitées. ».
- Liste groupée par jour (« Aujourd'hui, mardi 15 décembre », « Demain, … », puis « Jeudi 17 décembre ») ; confirmés à partir d'aujourd'hui, heure croissante. Historique : passés, terminés, annulés, jours du plus récent au plus ancien, heure croissante dans un jour, sans demandes. Grille à colonnes fixes (heure / animal+client / prestation+durée+prix / lieu / statut / Agenda), ≥ 44 px, ligne cliquable. Annulé : heure barrée, pastille rouge. Sans résultat : « Aucun rendez-vous ne correspond à cette recherche. ». < 1100 px : plus de colonne lieu ; téléphone : heure, « animal · client », « prestation · lieu », chevron.
- Fiche : absente sans sélection. Sélection : 400 px à droite ; < 1100 px et téléphone : plein écran dans la fenêtre avec « Retour à la liste ». Contenu : statut (+ expiration) et croix ; avatar, animal, « espèce · client » ; `RequestSlotChoices` si plusieurs horaires ; date et heures, prestation durée prix, lieu et adresse ; message du client ; Voir sur l'agenda, Appeler (`tel:`, un seul), Fiche client, Fiche animal. Pied : demande = Accepter la demande, Proposer un autre horaire, Refuser la demande ; confirmé = Déplacer, Modifier, Marquer comme terminé, Annuler le rendez-vous ; passé = « Reprendre un rendez-vous » (comme Dupliquer). Menu « ⋯ » à gauche de la croix : Dupliquer, Client absent — annuler (à signaler). Échap ferme la fiche puis la fenêtre ; focus revient sur la ligne ; recliquer la ligne sélectionnée ne ferme pas.
- Modifier / Dupliquer : à la réouverture, restaurer onglet, lieu, recherche, sélection (gardés dans le contexte).
- Tests `tests/appointments-manager.spec.ts` : pas d'`aside` à l'ouverture, bloc avec le bon nombre ; 1440 et 1366 nom complet, aucun bouton hors fenêtre ; clic ligne / croix / Échap ; 390 px pas de bloc vide, fiche à l'écran ; 3 horaires nom visible ; demande > 30 jours visible ; Historique ordre et barré ; garde « 14h00 » et `capitalize`.
- Mettre à jour `DESIGN.md`. Commit, stop.

## Phase 3 : arriver sur la bonne demande (maquettes 2 et 7)

Contrat `openManager(appointmentId?, options?)`, documenté dans `appointments-context.tsx` :
- avec id : onglet À venir (à venir ou en attente) ou Historique (passé), lieu Tous, recherche vide, fiche ouverte, défilement `scrollIntoView({ block: "center" })` (smooth sauf `prefers-reduced-motion`), ligne entourée tant que la fiche est ouverte, bloc déplié si besoin ;
- sans id : ouverture normale ; `pendingOnly` = bloc déplié en entier, liste en haut ;
- `reschedule: true` : fiche + formulaire de nouvel horaire ;
- id inconnu : ouverture normale + toast « Cette demande n'existe plus. ».

Appelants : dashboard-requests-card (clic → `openManager(id)`, « Voir les N demandes » → `pendingOnly`), notifications-bell (Choisir / Détails → `openManager(id)`), running-dog, agenda-side-panel, header-search, map-modes, floating-actions.

Tests : depuis cloche, accueil, chien : `toBeInViewport`, fiche ouverte, ligne entourée ; demande dans 5 semaines, déjà acceptée, id inconnu, 390 px. Adapter les 3 specs existantes sans affaiblir. Commit, stop.

## Phase 4 : « Voir sur l'agenda » (maquettes 5 et 9)

Étendre `showOnAgenda` / `highlightedAppointmentId`, pas de second mécanisme.
- Agenda / Voir sur l'agenda : fermer la fenêtre, aller à `/dashboard/agenda?rdv=<id>` (déjà sur l'agenda : mise à jour d'état directe).
- `agenda-view.tsx` : paramètre `rdv` (comme `date`, `demandes`), semaine et jour (`weekOffsetOf`, `dayOffsetOf`), vue semaine sur ordinateur, jour sur téléphone, `setHighlightedAppointmentId`. Plusieurs horaires : tous les créneaux visibles, le premier entouré. Introuvable : toast « Ce rendez-vous n'existe plus. ».
- Barre en haut : avatar, « animal · client », date, heures, lieu, statut, Retour à la liste (`openManager(id)`), Ouvrir la fiche. Reste tant que `rdv` est présent ; disparaît au changement de semaine / jour / vue ou clic sur un autre rendez-vous (`router.replace` sans `rdv`).
- Anneau tant que la barre est là ; les 8 s du panneau des demandes ne changent pas.
- Barre = `region` nommée ; rendez-vous entouré : focus clavier et `aria-current="true"`.

Tests : URL avec `rdv`, bonne semaine, entouré, barre ; Retour à la liste ; changer de semaine retire la barre ; 390 px vue jour ; id inconnu : toast, pas d'erreur console. Commit, stop.

## Phase 5 : vérification finale

- Rejouer les 12 constats, capture avant / après.
- Parcours aux cinq largeurs : ouverture, cloche, accueil, clic ligne, Historique, Voir sur l'agenda, retour.
- tsc, eslint, `npm run test:unit`, specs touchées et `agenda-*.spec.ts`.
- Clavier (ordre visuel, Échap, focus visible), lecteur d'écran (« animal, client, date, statut »).
- Contraste des pastilles et du bloc orange ≥ 4,5:1.
- Rapport final : fait, reste, non vérifié.

Si le prompt contredit le code ou `CLAUDE.md` : ne pas trancher seul, l'écrire et attendre.
