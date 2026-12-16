# E-mails : vérification dans les vraies messageries

Pour Loïc, phase 4 du chantier e-mails (décembre 2026). Tu fais les envois toi-même, vers tes propres adresses. Coche au fur et à mesure et note ce qui ne va pas (messagerie, mode, e-mail, capture si possible).

## Avant de commencer

- Les nouveaux e-mails ne sont pas encore en ligne : ils sont dans les commits locaux (2296083 → cd530b7). Pour les recevoir, il faut les pousser et les déployer, ou passer par un espace de préproduction qui envoie de vrais e-mails. C'est toi qui décides.
- La photo n'apparaît que si l'adresse du site est publique (elle est servie par `/reserver/<ton-adresse>/photo`). Sur ton ordinateur, les e-mails ne partent pas : ils s'affichent dans le terminal.
- Utilise un espace de test **à toi**, avec la page de réservation publiée, une photo de profil et un thème autre que celui par défaut (Sauge par exemple). Le « client », c'est une autre de tes adresses.
- L'aperçu sans envoi reste disponible : `npm run emails:apercu`, puis ouvrir `.claude/captures/emails/index.html`.

## Comment déclencher chaque e-mail

| E-mail | Comment le recevoir |
|---|---|
| Demande envoyée (client) + Nouvelle demande (pro) | Réserver depuis ta page publique, avec ton adresse « client » ; une fois avec un seul horaire, une fois avec trois |
| Rendez-vous confirmé (avec `.ics`) | Accepter la demande dans l'agenda |
| Rendez-vous déplacé (avec `.ics`) | Changer la date ou l'heure d'un rendez-vous confirmé |
| Lieu modifié | Changer le lieu d'un rendez-vous confirmé |
| Rendez-vous annulé | Annuler un rendez-vous confirmé |
| Demande non acceptée | Refuser une demande |
| Demande expirée (client + pro) | Laisser une demande sans réponse jusqu'à son expiration |
| Rappel de rendez-vous | Un rendez-vous confirmé dans les 24 ou 48 heures (Paramètres › Rappels) |
| Relance | Envoyer une relance depuis Relances |
| Code de connexion, mot de passe, invitation | Se connecter avec la double authentification, « mot de passe oublié », inviter une adresse dans l'équipe |

## Messageries à vérifier

- [ ] Gmail sur le site
- [ ] Gmail sur téléphone (application)
- [ ] Outlook sur Windows (le logiciel)
- [ ] Outlook sur le site (outlook.com)
- [ ] Apple Mail sur iPhone
- [ ] Orange ou SFR (messagerie du site)

## Pour chaque messagerie

Au moins : demande envoyée, rendez-vous confirmé, rendez-vous annulé et nouvelle demande (pro).

**Images bloquées** (avant de cliquer sur « Afficher les images »)
- [ ] Le rond avec les initiales (« PF ») apparaît à la place de la photo, ou au moins les initiales
- [ ] Le nom et le métier du professionnel sont lisibles
- [ ] Dans les e-mails pour le pro, « 1002 Pattes » est écrit à la place du logo

**Images affichées**
- [ ] La photo est ronde et nette ; pas de bannière
- [ ] Les couleurs sont celles du thème de la page (boutons, carte de date)
- [ ] La carte de date (mois, jour, heure en « 14 h ») est bien alignée
- [ ] Une seule action principale (bouton plein) ; « Appeler » est un bouton à contour

**Mode sombre** (téléphone et Outlook en thème sombre)
- [ ] Le texte reste lisible partout, y compris le badge d'état et le bas de page
- [ ] Les boutons gardent un texte lisible
- [ ] La photo et le logo ne disparaissent pas sur le fond sombre

**Téléphone**
- [ ] Rien ne dépasse à droite ; pas besoin de zoomer
- [ ] Une adresse longue passe à la ligne proprement

## Objet et expéditeur

- [ ] Chaque e-mail a un objet, lisible dans la liste de la boîte de réception (par exemple « Rendez-vous confirmé — Jeudi 17 décembre à 14:00 »)
- [ ] L'expéditeur affiché est le bon nom (pas une adresse technique)
- [ ] La ligne d'aperçu sous l'objet reprend le début utile du message, pas « Bonjour » ni du code

## Liens et pièces jointes

- [ ] « Voir l'itinéraire » ouvre la carte à la bonne adresse (pour un rendez-vous au cabinet seulement)
- [ ] « Appeler Pauline » lance l'appel sur iPhone et Android ; absent si le professionnel n'a pas de téléphone
- [ ] La pièce jointe `.ics` s'ajoute au calendrier (Google Agenda, Outlook, Calendrier de l'iPhone) à la bonne date et heure
- [ ] Après un déplacement, le nouveau `.ics` met bien à jour l'événement
- [ ] « Répondre » depuis l'e-mail du client arrive chez le professionnel (pas chez 1002 Pattes)
- [ ] « Répondre » depuis l'e-mail « Nouvelle demande » arrive chez le client
- [ ] L'e-mail n'arrive pas dans les indésirables (Gmail, Outlook, Orange)

## Ce qu'il faut me renvoyer

Pour chaque défaut : la messagerie, clair ou sombre, l'e-mail concerné, ce que tu vois (une capture si possible). Je corrige dans `design.ts` autant que possible, sans toucher aux objets ni aux textes.
