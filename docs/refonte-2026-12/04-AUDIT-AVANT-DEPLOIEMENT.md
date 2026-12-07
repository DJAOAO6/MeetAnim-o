# Audit avant déploiement — 7 décembre 2026

Dix agents ont testé le logiciel local (version 044e146) :
- trois ostéopathes : Pauline en tournée sur téléphone, Marc au cabinet sur ordinateur, Julie qui démarre ;
- trois clients de la page de réservation : Kévin, pressé, avec son chien ; Monique, 68 ans, propriétaire de chevaux et peu à l'aise avec Internet ; Sarah, avec son chat, attentive à la confiance ;
- quatre experts : menus et utilisabilité, design, accessibilité, verdict de mise en service.

Leurs rapports complets, avec captures, sont dans `.claude/captures/audit-personas/`.

Le chiffre entre crochets indique combien d'agents ont relevé le point de leur côté.

## Verdict d'ensemble

- **La refonte se voit.** Le style sobre est appliqué partout ; aucune page ne déborde en largeur, à aucune taille d'écran. La barre de l'agenda ne bouge plus, et la terre cuite et l'ardoise passent les contrastes.
- **L'espace professionnel est jugé pratique.**
  - Plus apprécié : facture jointe en un geste, glisser-déposer confirmé, recherche, fiche client.
  - Écrans restés dans l'ancien style : Paramètres › Prestations, Disponibilités et Mise en page.
- **La page de réservation fonctionne mais rassure mal.** Elle fait encore « modèle générique » :
  - des cartes blanches empilées ;
  - la même photo de chien pour trois prestations ;
  - la police Nunito au lieu d'Inter ;
  - une grande ombre.

  La fin du parcours sur téléphone pose problème (voir A1).
- **Verdict de mise en service :** « à reprendre » avant correction de deux défauts bloquants, aujourd'hui corrigés (voir « Déjà corrigé »).

## Déjà corrigé (commit e62f690, non poussé)

- **Envoi des documents :** « Ajouter le document » rechargeait la page et coupait l'envoi. Le document n'était souvent pas enregistré, sans aucun message.
- **Construction chez l'hébergeur :** elle aurait échoué, parce que l'hébergeur garde les anciens fichiers de « Lieux », qui ne compilent plus. Des fichiers de remplacement sont ajoutés, et une simulation de la source de l'hébergeur passe sans erreur.
- **Bouton de la page introuvable et de /plateforme :** il s'affichait en texte nu.
- **Agenda sur téléphone en thème sombre :** le titre de la période était invisible.
- **Base locale :** les données « Agent Test » laissées par les agents sont supprimées.

## Avant le déploiement

### Page de réservation

- **A1. Case de consentement cachée sur téléphone [5].** À l'étape 4, la case « J'accepte… » passe sous la barre du bas. Le bouton reste pâle sans dire pourquoi.
  - Correction : marge de défilement à la hauteur de la barre, et une phrase près du bouton (« Cochez la case… »).
- **A2. « Réserver mon rendez-vous » promet une réservation [3].** C'est une demande que la praticienne doit valider.
  - Correction : « Envoyer ma demande ».
- **A3. Prix [3].**
  - « Total estimé » alors que le prix est fixe.
  - Des frais de déplacement fixes affichés « dès 65 € · des frais peuvent s'ajouter ».
  - Correction : afficher le vrai total dès le choix du lieu, et retirer « estimé ».
- **A4. « Basée en Rouen et Normandie » [3].**
- **A5. Prestation à un seul lieu.** L'ostéopathie équine n'existe qu'à domicile, mais le lieu n'est pas présélectionné : « Continuer » ne réagit pas et Monique s'arrête là.
- **A6. Champs oubliés à l'étape 3 [3].**
  - Neuf alertes « Champ requis » partent en même temps et le focus reste sur le bouton.
  - Les sections repliées ne montrent pas d'erreur, et les champs obligatoires ne sont pas annoncés aux lecteurs d'écran.
  - Correction : aller au premier champ en erreur et marquer la section.
- **A7. Formulaire [3].**
  - « 123456 » est accepté comme numéro de téléphone.
  - Le texte d'exemple du champ téléphone est le vrai numéro de Pauline.
  - « Rouen » et « Luna » ressemblent à des valeurs déjà remplies.
- **A8. Encadré « Créneaux recommandés » sur téléphone.** Il déborde de l'écran (413 px pour 390). Il recommande le créneau déjà choisi et dit « Le professionnel » au lieu du prénom.
- **A9. Annulation.** Une phrase sur la façon d'annuler. Aujourd'hui, rien n'en parle.

### Espace professionnel

- **A10. Relances [2].** Des rappels datés de février à juillet 2027 sont « À relancer ». « Lancer les rappels » les coche tous : un clic sur « Envoyer » les enverrait des mois trop tôt.
  - Le statut est enregistré en base au lieu d'être déduit de la date.
- **A11. Liens de l'Accueil qui mènent à une impasse [3].**
  - « Répondre » ouvre la liste « Cette semaine », qui ne contient pas la demande.
  - « Voir la tournée » ouvre « Aucune journée à venir ».
  - Une relance cliquée n'apparaît pas dans la liste.
- **A12. « Accepter » enregistre au premier appui**, sans retour possible.
  - Correction : un message « Accepté — Annuler » pendant quelques secondes.
- **A13. Clavier et lecteur d'écran.**
  - La fiche d'un rendez-vous dans l'agenda ne prend pas le focus ; on n'atteint pas « Modifier » au clavier.
  - Le tiroir du menu sur téléphone, fermé, reste atteignable au clavier ; ouvert, il ne garde pas le focus.
  - Le tiroir fermé laisse une ombre grise sur le bord gauche de tous les écrans du téléphone [2].
- **A14. Textes [3].**
  - « hébergement Vercel », « ON/OFF », « OUI/NON » ;
  - « tableau de bord » au lieu d'« Accueil » ;
  - trois verbes pour la même action sur une demande : Valider, Accepter, Répondre. À unifier sur « Accepter ».
- **A15. Aide et accès.**
  - Il n'y a aucune entrée « Aide / Contact », alors que l'interface dit « Contactez le support ».
  - `/inscription` affiche « Page introuvable », et la page de connexion ne dit pas que l'accès se fait sur invitation.
- **A16. Prix pré-remplis.** Une nouvelle prestation propose 60 € et 70 € et coche « Chien » d'avance.
- **A17. Agenda sur portable (1280 px).**
  - Le dimanche est coupé en vue Semaine.
  - En vue Mois, le samedi est tronqué et le dimanche invisible.
  - Pendant ce temps, la colonne de droite occupe 310 px presque vides.
- **A18. Disponibilités.**
  - Le bouton « Enregistrer » est 2 400 px plus bas que les horaires.
  - Changer de section perd les modifications sans prévenir.
- **A19. « Prochain rendez-vous » [2].** Il donne l'heure sans la date, et comptait aussi une demande en attente.

## Corrections du 7 décembre (après les réponses de Loïc)

Décisions appliquées :
- **Factures** : visibles, jointes et modifiables seulement par le titulaire et les comptes qui ont le droit « Finances ». Contrôle côté serveur (liste, ouverture du fichier, envoi, modification, retrait) et à l'écran (« + Facture » et le type « Facture » masqués).
- **Table `AnimalDocument`** : gardée pour ce déploiement (aucune migration ajoutée).
- **Réservation au style sobre** : Inter par défaut (« Nunito » enregistré devient Inter), coins de 8 px, plus de grande ombre ni de capitales grasses, photos génériques retirées (seule la photo choisie par le praticien s'affiche).
- **Aide et contact** : nouvelle page `/dashboard/aide`, dans le menu du compte et le tiroir du téléphone. Elle donne le contact du titulaire de l'espace ; pour le titulaire lui-même, celui du responsable de 1002 Pattes.
- **Suppression des clients** : le titulaire d'un espace (rôle Administrateur) a déjà tous les droits. « Camille » est un praticien d'équipe : son droit se règle dans Équipe. Rien à changer.

Points A1 à A19 :
- **A1** : bouton « Envoyer ma demande » toujours actif ; sans la case cochée, la case vient à l'écran, en rouge, avec « Cochez la case ci-dessus… ».
- **A2** : « Envoyer ma demande ».
- **A3** : frais fixes compris dans le prix affiché, « Total » sans « estimé » ; « dès » seulement pour des frais selon le secteur.
- **A4** : l'en-tête donne le secteur tel qu'écrit, sans « Basée en ».
- **A5** : une prestation ouverte à un seul lieu le présélectionne.
- **A6** : focus sur le premier champ à compléter, une seule annonce, rubriques repliées marquées « À compléter », champs obligatoires annoncés.
- **A7** : téléphone à 10 chiffres (ou international) ; exemples « Rouen », « Luna », « 76000 » et numéro retirés ; « Adresse e-mail ».
- **A8** : encadré resserré, sans débordement ; le créneau déjà choisi n'est plus recommandé (une ligne dit qu'il tombe pendant un passage) ; prénom du praticien.
- **A9** : phrase sur l'annulation, avec le numéro cliquable.
- **A10** : « À relancer » / « À venir » déduit de la date d'échéance ; l'envoi groupé ne part que pour les échéances atteintes.
- **A11** : « Répondre » ouvre la demande ; « Voir les N demandes » ouvre les demandes en attente ; « Voir la tournée » ouvre sa date ; une relance cliquée ouvre la liste « À relancer » ; « Ce mois-ci » garde les relances en retard.
- **A12** : « Accepter » affiche « Annuler » pendant 8 s ; l'acceptation (et l'e-mail au client) part à la fin du délai, ou tout de suite si l'on quitte la page.
- **A13** : la fiche d'un rendez-vous prend le focus et le garde ; le tiroir fermé n'est plus atteignable ni ombré ; ouvert, il garde le focus et se ferme avec Échap.
- **A14** : « Accepter » partout ; « oui/non », « activée/désactivée » ; « Vercel » retiré ; « accueil » au lieu de « tableau de bord ».
- **A15** : page Aide et contact ; `/inscription` explique l'accès sur invitation ; la connexion le dit aussi.
- **A16** : nouvelle prestation sans prix ni espèce d'avance ; le prix manquant est signalé.
- **A17** : colonne de droite de l'agenda à partir de 1536 px ; en dessous, elle passe sous la grille.
- **A18** : barre « Enregistrer les disponibilités » collée en bas de l'écran ; changer de section demande confirmation s'il reste des modifications.
- **A19** : « Prochain rendez-vous » donne le jour, et ne compte que les rendez-vous confirmés à venir.

## Juste après le déploiement

- **Réservation**
  - Le motif de consultation n'est pas repris au récapitulatif.
  - On ne peut pas déclarer plusieurs animaux.
  - « Chez vous » ne convient pas pour un cheval en pension.
  - Le numéro de la praticienne n'est pas cliquable et n'apparaît pas au récapitulatif.
  - « Email » est à remplacer par « Adresse e-mail ».
  - Un code postal sans tournée ne donne aucun retour.
- **Limite de 60 vérifications de créneau par 5 minutes et par adresse internet.**
  - Elle renvoie une erreur 500 et le message « Impossible de vérifier », sans dire d'attendre.
  - Sur réseau mobile, beaucoup d'abonnés partagent la même adresse : à revoir.
- **Paramètres**
  - Restés dans l'ancien style : Prestations, Disponibilités, Mise en page.
  - Réglages en double : couleurs et « Effet patte » dans deux sections, trois réglages du menu, la police « Nunito (par défaut) » proposée.
  - Les réglages de la page publique sont éclatés en trois endroits.
- **Agenda**
  - « Modifier » ouvre un formulaire différent de la création.
  - « Nouveau rendez-vous » présélectionne un jour passé.
  - Un rendez-vous au cabinet est vert alors que la légende dit terre cuite.
  - Sur téléphone, une demande en attente repousse la grille.
  - Sur tablette en portrait, le menu ouvert prend un tiers de l'écran.
- **Vocabulaire**
  - Relance et rappel sont mélangés.
  - Quatre noms désignent une fermeture.
- **Contrastes**
  - Les bords des champs sont trop pâles (1,3 à 2,5:1, pour 3:1 demandé).
  - Le gris « Fermé » de la palette classique fait 2,5:1.
- **Confiance (page de réservation)** : formation, diplômes, une vraie présentation. C'est surtout du contenu à remplir par la praticienne.

## Plus tard

- **Identité propre de la page de réservation** : moins de cartes, une ligne « Tournées » dans l'en-tête, des photos du praticien.
- **Deux notions sous le même nom « Tournées »** : les tournées récurrentes et les journées datées.
- **Une seule rubrique « Ma page de réservation »** dans les Paramètres.
- **Page d'accueil publique** qui explique le produit.
- **Mentions légales**, avant toute ouverture publique.
- **Accessibilité** : lien « Aller au contenu », heures de réservation navigables aux flèches.
- **Divers** : anglicismes (« Top », « Post Instagram »), Studio sur téléphone, avis clients (décision).

## Décisions à prendre

1. **La demande « ipope » (9 décembre, 09:15)** a été acceptée dimanche soir, pendant les tests. Aucun agent ne reconnaît l'avoir fait. L'as-tu acceptée toi-même ?
2. **Factures jointes aux fiches** : visibles par toute l'équipe, ou seulement avec le droit « Finances » ?
3. **Retour arrière** : la migration des documents supprime l'ancienne table `AnimalDocument`, qui n'a jamais été remplie. Si la nouvelle version pose problème, l'ancienne ne fonctionnerait plus sans restaurer la sauvegarde.
   - Option 1 : garder la migration, et restaurer la sauvegarde d'avant déploiement en cas de retour arrière.
   - Option 2 : ne supprimer la table qu'au déploiement suivant.
4. **Réservation au style sobre** (Inter, coins de 8 px, sans grande ombre, moins de cartes) : avant le déploiement ou juste après ?
5. **Contact affiché dans l'aide** : quelle adresse ou quel numéro ?
6. **Droits de suppression** : le compte de test « Camille » (praticien) ne peut supprimer ni client ni animal. Est-ce voulu pour un praticien titulaire de son espace ?
