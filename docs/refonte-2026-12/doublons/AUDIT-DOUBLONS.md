# Chantier 6 : doublons de clients, audit (2026-12-16)

Lecture du code de la branche `chantier-stabilite-ui`, sans aucune modification de données ni migration. Arrêt ici, comme convenu : la suite attend ton feu vert.

## Par où un client entre dans la base

| Entrée | Code | Contrôle du doublon aujourd'hui |
|---|---|---|
| Nouveau client (fiche, avec ses animaux) | `createClientWithAnimalsAction` | **Aucun** |
| Création rapide dans un rendez-vous | `createClientAction` | **Aucun** |
| Réservation en ligne, demande de RDV | `findOrCreateClientAndAnimal` (appointments-actions) | Même e-mail **et** même nom de famille, sans casse ; un client archivé revient |
| Import de fichier | `clients-import-actions.ts` | E-mail, puis téléphone, puis nom + prénom + commune (accents et casse ignorés) ; doublons du fichier entre eux compris |
| Modification d'une fiche | `updateClientAction` | **Aucun** |
| Agenda connecté, API, tournées | | Ne créent pas de client |
| Données de démonstration, mesures | `prisma/seed.ts`, `scripts/bench-map.ts` | Base de dev ou de test seulement |

Le contrôle ne se fait que côté serveur, et seulement pour l'import et la réservation. La base n'a **aucune contrainte d'unicité** : un index simple sur l'e-mail, sans tenir compte de la casse. Tout est bien cloisonné par espace : chaque requête passe par la base de l'espace (`currentDb`, `dbForSlug`), donc aucune fuite entre professionnels.

## Les situations du premier jour

1. **Import**
   - Bien : doublons du fichier, doublons avec la base, import rejoué sans créer de doublon (Compléter ou Ignorer), aperçu des lignes déjà en base.
   - Manque :
     - un **choix par doublon** : un seul choix vaut pour tout le fichier ;
     - le nombre de lignes invalides dans l'aperçu ;
     - la distinction entre un doublon certain et un doublon probable.
   - Risque : **même téléphone = même client**. Deux personnes d'un foyer qui partagent un numéro sont fusionnées. Un client archivé est complété mais reste archivé.
2. **Réservation en ligne**
   - Reconnaît le client importé si l'e-mail et le nom de famille sont identiques.
   - « Hélène » et « Helene », un nom composé écrit autrement, ou un e-mail absent ou différent : une seconde fiche est créée.
   - Le téléphone n'est pas regardé.
3. **Création à la main** : aucun avertissement « Ce client existe déjà », ni pendant la saisie ni à l'enregistrement.
4. **Double envoi** : le bouton se désactive pendant l'envoi. En revanche, deux onglets, deux appareils ou une requête renvoyée créent deux fiches (rien d'idempotent côté serveur).
5. **Modification** : on peut donner à une fiche l'e-mail ou le téléphone d'une autre, sans avertissement.
6. **Archivé recréé** : à la main, une nouvelle fiche est créée sans proposer de restaurer l'ancienne. La réservation, elle, restaure.
7. **Foyer** : un client avec plusieurs animaux, c'est bien le modèle. L'import fusionne pourtant deux personnes au même téléphone (point 1).
8. **Doublons proches** (faute de frappe, nom et prénom inversés, tirets) : aucune suggestion.

Il n'existe pas non plus de **fusion de deux fiches**, et la logique est éparpillée : trois règles différentes (import, réservation, rien), sans service commun.

## Données existantes

Script en lecture seule : `scripts/detect-client-duplicates.ts`.
- Il regroupe par espace : certain = même e-mail ; probable = même téléphone avec le même nom de famille, ou même nom et prénom (dans n'importe quel ordre) dans la même commune.
- Il ne modifie rien. Il n'affiche que des identifiants (`--details` pour les noms).
- Base locale : 30 clients, 1 groupe certain (3 fiches au même e-mail), 1 probable.
- **Pas lancé sur la production** : à faire avec toi, avant toute décision.

## Correction proposée (après ton accord)

1. **Un seul service** (`src/lib/client-identity.ts`) :
   - normalisation : e-mail en minuscules et sans espaces ; téléphone au format unique (06, +33 6 et 0033 6 confondus) ; noms sans accents, tirets ni espaces ;
   - recherche de doublon certain et probable ;
   - fusion.

   Il serait utilisé par la création à la main, la création rapide, la réservation, l'import et la modification.
2. **Création et modification** : avertissement en direct « Ce client existe déjà », avec un lien vers la fiche et « Restaurer » si elle est archivée. Créer quand même reste possible (homonymes).
3. **Réservation** : rattachement automatique seulement si c'est certain (même e-mail normalisé). Si c'est probable (même téléphone et nom proche), une nouvelle fiche est créée avec une suggestion de rapprochement pour le professionnel. Jamais de rattachement silencieux sur une simple ressemblance : c'est ce qui protège les données d'un client des autres (RGPD-16).
4. **Import** : un choix par doublon dans l'aperçu (ignorer, compléter, créer), le nombre de lignes invalides, et le même téléphone traité comme « probable » et non plus comme certain.
5. **Fusion de deux fiches** : on garde la fiche voulue ; rendez-vous, animaux, séances, notes, rappels, tournées, documents et factures de l'autre y sont rattachés, avec confirmation et trace dans le journal.
6. **Base de données** (migration, **avec ton feu vert seulement**) :
   - ordre : détecter (script ci-dessus), nettoyer avec toi, puis poser les contraintes ;
   - un index unique par espace sur l'e-mail normalisé, quand il n'est pas vide ;
   - une colonne de téléphone normalisé, indexée (simple index, pas unique : un foyer peut partager un numéro).

## Questions

- Rattacher automatiquement une réservation sur le **seul e-mail** (sans le nom), c'est le comportement avant RGPD-16. Garder l'exigence du nom, ou passer par une suggestion ?
- Faut-il lancer le script de détection sur la production maintenant (lecture seule) ?

## Fait le 2026-12-17, sans migration

- Règle unique : `src/lib/client-identity.ts`, testée seule (`tests-unit/client-identity.test.ts`).
- Nouveau client, création rapide dans un rendez-vous, modification d'une fiche : avertissement en direct « Ce client existe (peut-être) déjà ».
  - Gestes proposés : « Ouvrir la fiche », « Choisir ce client » dans un rendez-vous, « Restaurer » si la fiche est archivée.
- Même e-mail : le serveur refuse, sauf « Créer quand même » ou « Enregistrer quand même ». En modification, le refus ne joue que si l'e-mail change.
- Import : un même téléphone ne rattache plus à une fiche que si le nom de famille est aussi le même.
- Restent en attente de ta réponse : la règle de la réservation, la fusion de deux fiches, l'aperçu d'import par doublon, la migration (contraintes en base). Sans contrainte en base, deux enregistrements exactement simultanés peuvent encore passer.

## Option C, 2026-12-17

Loïc suit la recommandation : la réservation en ligne garde la règle RGPD-16 (e-mail ET nom pour rattacher seule). Une demande dont la fiche ressemble à un client connu affiche dans la gestion des rendez-vous « Ce client semble déjà avoir une fiche » ; « Rattacher » fusionne la fiche de la demande dans la fiche existante (même droit que la suppression). Fusion manuelle depuis la fiche : menu « Fusionner avec une autre fiche ».
