# Étude : la journée sans réseau et l'icône sur l'écran d'accueil

22 décembre 2026. Étude seulement : aucun code écrit. Décisions de Loïc au § 6.

## 1. Aujourd'hui

- **Sans réseau, le logiciel ne s'ouvre pas** : page d'erreur du navigateur.
- S'il était déjà ouvert, l'agenda déjà chargé reste à l'écran. Changer de page ou enregistrer échoue.
- Ajouté à l'écran d'accueil, rien n'est prévu pour qu'il se comporte comme une application (ni manifeste, ni grandes icônes).
- La connexion dure **7 jours à partir du mot de passe**, même en l'utilisant tous les jours (`sessionDurationMs`, jamais prolongée).

## 2. Ce que le pro verrait

1. Il active « Garder ma journée sur ce téléphone », une fois, dans Mon compte.
2. À chaque utilisation avec du réseau, la copie se met à jour toute seule.
3. Sans réseau, le logiciel ouvre une page « Ma journée » : les rendez-vous dans l'ordre, avec Appeler et Itinéraire. En haut : « Sans réseau. Copie de 8 h 12. »
4. Rien ne se modifie dans cette page. Au retour du réseau, un bouton rouvre le logiciel.

La copie date de la dernière ouverture avec du réseau. Un rendez-vous annulé ou déplacé depuis n'y est pas : l'heure de la copie doit donc toujours être visible.

## 3. Données gardées sur le téléphone

| Gardé | Jamais gardé |
|---|---|
| heure et durée | historique, antécédents, comptes rendus |
| nom du client, téléphone, adresse du rendez-vous | e-mail du client, prix, factures |
| nom et espèce de l'animal, prestation | photos, pièces jointes, reste du fichier clients |

Les notes du rendez-vous sont à trancher : utiles (code du portail), mais elles peuvent contenir des remarques de santé.

**Effacement** : à la déconnexion, au changement de compte, si l'option est coupée, et automatiquement une fois les jours passés. Jamais de copie pendant une assistance de la plateforme.

**Limite à accepter** : sans réseau, le mot de passe ne peut pas être vérifié. Qui déverrouille le téléphone lit la copie. Un téléphone volé et resté hors ligne ne peut pas être vidé à distance. Chiffrer la copie protégerait peu : la clé serait sur le même téléphone. La vraie protection est le verrouillage de l'appareil, que la CNIL recommande aussi ; l'écran d'activation doit le dire. D'où une option coupée par défaut, à activer appareil par appareil, jamais sur un poste partagé.

## 4. Icône sur l'écran d'accueil

- **À faire** : un manifeste, des icônes de 192 et 512 px (la seule grande icône actuelle fait 180 px), la couleur de la barre du téléphone, une courte aide « Installer » dans « Plus ».
- **iPhone** : l'installation passe par le menu Partager, on ne peut pas la déclencher par un bouton. L'application installée a sa propre mémoire : il faudra s'y connecter une fois.
- **Android** : le navigateur peut proposer l'installation.
- **Connexion** : avec la règle actuelle, l'application redemanderait le mot de passe chaque semaine.

## 5. Réalisation proposée

| Étape | Contenu | Risque |
|---|---|---|
| A. Icône | manifeste, icônes, aide « Installer » | faible |
| B. Ma journée | option, copie, page sans réseau, effacements | moyen |
| C. Essai réel | un iPhone et un Android, en mode avion | indispensable |

Choix techniques :

- **Un service worker minimal**, écrit à la main, sans nouvelle dépendance. Il demande toujours la page au serveur et ne sert « Ma journée » que si le réseau ne répond pas. Il ne garde aucune page de l'espace professionnel : pas de version périmée après une mise à jour.
- La copie va dans la base du navigateur (IndexedDB), écrite depuis les rendez-vous déjà chargés. Aucune nouvelle table, aucune migration.
- Page de réservation des clients : pas concernée.
- Un interrupteur côté serveur retire le service worker si un problème apparaît.
- `experimental.useOffline` de Next (reprise automatique des demandes) : écarté pour l'instant, encore expérimental, et il n'ouvre pas une page sans réseau.

Tests à prévoir : ouverture sans réseau, copie datée, aucune donnée interdite dans la copie, effacement à la déconnexion et au changement de compte, un compte ne voit jamais la copie d'un autre.

**Écarté** : modifier sans réseau. Deux personnes (pro et secrétariat, ou un client qui réserve) pourraient prendre le même créneau.

**À vérifier sur un vrai iPhone** : Safari peut effacer les données d'un site non utilisé pendant 7 jours. Les applications installées en seraient dispensées, mais les sources trouvées sont anciennes et se contredisent. Sans gravité ici : la copie se refait à chaque ouverture.

## 6. Décisions (validées par Loïc le 22 décembre 2026 : les trois conseils)

1. **Durée gardée** : aujourd'hui et demain (conseillé), ou 7 jours.
2. **Notes du rendez-vous** : non (conseillé), ou oui.
3. **Connexion** : garder 7 jours fixes, ou prolonger tant que le logiciel est utilisé (conseillé, avec un maximum de 30 jours).

La politique de confidentialité et le document RGPD devront mentionner cette copie.

## Sources

- Next.js 16, guides « Progressive Web Apps » et « Offline support » (`node_modules/next/dist/docs`)
- WebKit : [bug 237350](https://bugs.webkit.org/show_bug.cgi?id=237350), [bug 209501](https://bugs.webkit.org/show_bug.cgi?id=209501), [bug 181849](https://bugs.webkit.org/show_bug.cgi?id=181849)
- CNIL : [liste de contrôle du guide de sécurité](https://cnil.fr/sites/cnil/files/2024-03/guide_securite_donnees_personnelles_checklist.pdf)
