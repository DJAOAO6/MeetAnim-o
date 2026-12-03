# Refonte 2026-12 — 3. Organisation des menus et des paramètres

Plan de la phase 5, **validé par Loïc le 3 décembre 2026** : Prestations dans les Paramètres, « Accueil », « Relances », colonne de sections à gauche. Règle suivie : **chaque chose à un seul endroit, sous un seul nom.**

## Ce qui gêne aujourd'hui

- L'**Agenda**, l'écran le plus utilisé, est rangé dans la catégorie « Planning » : il dépend d'une catégorie ouverte.
- Les mêmes écrans ont **deux noms** : « Tableau de bord » dans le menu, « Accueil » sur téléphone. Le mot « Rappels » désigne deux choses : la page « Rappels clients » (les animaux à relancer) et les rappels de rendez-vous des Paramètres.
- La **page de réservation se règle à trois endroits** : le lien dans « Mon cabinet », le texte dans « Infos publiques », la mise en page dans « Personnalisation › Page de réservation ».
- **« Personnalisation » cache quatre sous-onglets** dans un onglet : un deuxième niveau qu'on ne voit pas.
- Les **Prestations** sont une page du menu, avec un renvoi dans « Mon cabinet ». On les règle une fois, on ne les consulte pas chaque jour.
- « Lieux des animaux » n'est accessible que par un lien en bas de la liste des clients.

## Menu latéral (ordinateur)

Les catégories restent repliables. Celle de la page affichée s'ouvre seule.

| Aujourd'hui | Demain |
|---|---|
| Tableau de bord | **Accueil** |
| Planning ▾ Agenda · Tournées · Rappels clients | **Agenda** (accès direct, sous Accueil) |
| Clientèle ▾ Clients & animaux · Carte clients | **Clientèle ▾** Clients et animaux · Lieux des animaux · Relances |
| Gestion ▾ Prestations · Documents | **Tournées ▾** Tournées · Carte des clients *(module Tournées)* |
| Pilotage ▾ Statistiques | **Suivi ▾** Documents · Statistiques |
| En bas : Paramètres, puis le nom (Mon compte…) | inchangé ; Prestations passe dans Paramètres |

Une catégorie sans page visible (module fermé, pas d'accès aux chiffres) disparaît, comme aujourd'hui.

## Téléphone

- **Barre du bas** inchangée : Accueil · Agenda · Clients · Tournées · Menu. Sans le module Tournées, la 4ᵉ place va à **Relances**.
- **Tiroir** : le même plan que l'ordinateur, à plat (décision du 7 octobre).

## Paramètres

Une colonne de sections à gauche, en trois groupes, au lieu des onglets à deux niveaux. Chaque section a un seul bouton « Enregistrer ». Sur téléphone, c'est la liste « Section » de la phase 4, avec les mêmes groupes.

**Mon activité**
- **Mon cabinet** : profil, mode d'exercice, secteur d'intervention.
- **Prestations** : la page actuelle, déplacée ici. L'ancienne adresse y renvoie.
- **Disponibilités** : horaires, temps de déplacement, durée des rendez-vous, fermetures et ouvertures exceptionnelles.
- **Rappels** : rappel avant rendez-vous, rappels après consultation, rendez-vous passés.
- **Tournées** *(module)* : tournées récurrentes, lieux favoris, réglages de l'éditeur.

**Page de réservation** *(module Page publique)*
- **Lien et infos publiques** : le lien de réservation (sorti de « Mon cabinet »), le profil public, les réseaux, les infos pratiques et ce qui est visible.
- **Mise en page** : les sections et les couleurs de la page (sorti de « Personnalisation »).

**Mon logiciel**
- **Apparence** : thème et couleurs.
- **Menu et accueil** : comportement du menu, blocs de l'accueil, annonce des nouvelles demandes.
- **Agenda connecté** *(module)* : Google Agenda et Apple Calendar (ex-« Intégrations »).

Ce qui reste à part :
- **Mon compte** : mot de passe, double authentification, appareils. Il est personnel, alors que les Paramètres concernent tout le cabinet.
- **Administration**.

Les droits d'accès actuels ne changent pas.

## Les noms retenus

| Aujourd'hui | Demain |
|---|---|
| Tableau de bord / Accueil | Accueil |
| Rappels clients (page) | Relances |
| Disponibilités et rappels (onglet) | Disponibilités, et Rappels |
| Personnalisation | Apparence · Menu et accueil · Mise en page |
| Intégrations | Agenda connecté |
| Carte clients | Carte des clients |
| Clients & animaux | Clients et animaux |

## Côté technique

- **Adresses** : `/dashboard/parametres?tab=…` est gardé, avec de nouveaux identifiants. Les anciens restent compris : `schedule` → `availability`, `customization` → `appearance`. `/dashboard/prestations` renvoie à `?tab=services`. Le retour de Google garde `?tab=integrations`.
- **Fichiers touchés** : `src/data/navigation.ts`, `mobile-bottom-nav.tsx`, `settings-view.tsx`, `personalization-view.tsx` (découpé), `profile-settings-tab.tsx` (le lien en sort), la page Prestations, les titres des pages renommées.
- **Tests** : mise à jour des tests qui cliquent sur un onglet ou un libellé renommé, et un test des anciennes adresses.
- **Charge** : environ une journée. D'abord le menu (court), puis les Paramètres.
