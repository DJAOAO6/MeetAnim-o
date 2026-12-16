# Chantier 7 : audit des photos (2026-12-16)

Lecture du code de la branche `chantier-stabilite-ui`. Rien n'est corrigé : les décisions sont en fin de document.

## Comment c'est fait aujourd'hui

Toutes les images envoyées sont des **data URI dans la base** (champs texte), sans stockage de fichiers. Une seule source par image : pas de copie ailleurs, et donc pas de fichier orphelin, et rien à invalider après un remplacement.

- **Envoi** (`compress-image.ts`) : réduites dans le navigateur. Orientation EXIF respectée, 1 600 px au plus (640 px pour un animal), JPEG, PNG → WebP (transparence gardée). Refus au-delà de 700 ko (300 ko pour un animal).
- **Contrôle serveur** (`validate-image.ts`) : type annoncé, premiers octets réels, taille (800 000 caractères, 450 000 pour un animal).
- **Formats acceptés** : JPEG, PNG, WebP. Le HEIC d'iPhone est converti en JPEG par Safari ; ailleurs, il est refusé avec un message.

| Image | Champ | Envoyée depuis | Affichée |
|---|---|---|---|
| Photo du pro | `BusinessProfile.photo` | Paramètres › Profil, Mon compte, bienvenue | Page de réservation (rond), en-tête des e-mails aux clients |
| Logo | `BusinessProfile.logo` | Paramètres › Profil | Page de réservation (à la place de la photo, ou en pastille), e-mails si pas de photo |
| Couverture | `BusinessProfile.coverPicture` | Paramètres › Page publique | Page de réservation ; sans image : décor avec les animaux soignés |
| Photo de prestation | `Service.photoUrl` | Fenêtre de prestation | Page de réservation ; sans image : photo par espèce servie par le site |
| Photo d'animal | `Animal.photo` | Fiche de l'animal | Liste des clients, fiche client (onglets), fiche animal |
| Client | aucune | | Initiales |
| Logo 1002 Pattes | fichier `public/` | | E-mails de la plateforme |

- **Page de réservation** : lue en direct à chaque visite, aucun cache. Un changement se voit au prochain chargement.
- **E-mails** : la photo passe par `/reserver/<lien>/photo?v=<empreinte>`, une adresse publique, absolue et stable. Le `v` change avec la photo. Un ancien e-mail affiche toujours une image valide, la photo actuelle. Si la photo est supprimée, il montre les initiales. Texte de remplacement : les initiales, mises en forme. Aucune bannière.
- **Cloisonnement** : les photos d'animaux ne quittent jamais l'espace connecté du cabinet. Seules la photo ou le logo du pro sont publics, et seulement pour un espace publié.

## Écarts trouvés

1. **La photo de l'animal ne suit pas l'animal.** Elle n'apparaît que dans les fiches et la liste des clients. Partout ailleurs, on voit le pictogramme de l'espèce :
   - l'agenda et la barre « Voir sur l'agenda » ;
   - Gestion des rendez-vous (lignes et fiche) ;
   - la cloche ;
   - l'accueil ;
   - la carte (fiche flottante et liste) ;
   - les tournées ;
   - le formulaire de rendez-vous.

   Cause : les rendez-vous ne portent pas la photo. Elle pèse jusqu'à 300 ko, donc l'y ajouter alourdirait chaque chargement.
2. **La page de réservation embarque les images dans la page elle-même** :
   - jusqu'à environ 800 ko chacune : photo, logo, couverture, chaque prestation ;
   - rien n'est mis en cache d'une visite à l'autre ;
   - pas de version réduite pour le téléphone : la couverture de 1 600 px part aussi sur un écran de 390 px.

   Le poids réel d'une page bien remplie n'a pas été mesuré.
3. **La photo du pro n'apparaît pas dans le logiciel.** Le menu montre les initiales. À trancher : c'est peut-être voulu.
4. **Outlook sur ordinateur n'affiche pas le WebP.** Un logo envoyé en PNG devient du WebP, donc ce client voit les initiales. C'est le repli décidé le 16 décembre ; une conversion en PNG pour l'e-mail l'éviterait.

## Ce qui est en ordre

Une source par image ; pas de photo périmée ; repli identique partout (pictogramme d'espèce ou initiales, jamais d'image cassée) ; contrôle serveur du format ; orientation EXIF ; e-mails valides dans le temps ; aucune image privée accessible publiquement ; couverture chargée en priorité, recadrée (`object-cover`) dans un cadre de hauteur fixe (pas de saut à l'affichage).

## Correction proposée (à valider)

- **A. Photo de l'animal partout** :
  - une adresse de photo protégée, `/api/animals/<id>/photo?v=…`, réservée à l'espace connecté et en cache privé ;
  - les rendez-vous ne portent qu'un indicateur « a une photo » et une version, puis `SpeciesAvatar` affiche la photo partout où il sert déjà.
  - Sans migration : version = date de mise à jour de l'animal.
- **B. Page de réservation** : servir photo, logo, couverture et photos de prestation par des adresses versionnées (comme celle des e-mails), avec cache, en tailles adaptées au téléphone. Même rendu.
- **C. E-mails** : convertir le logo en PNG pour l'en-tête (Outlook). Facultatif.
- **D. Photo du pro dans le menu** à la place des initiales : seulement si tu le souhaites.

Non vérifié : rendu réel dans Gmail, Apple Mail et Outlook (aucun e-mail envoyé à une vraie personne) ; poids réel de la page de réservation avec toutes les images.
