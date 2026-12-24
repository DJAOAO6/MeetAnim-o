/**
 * Nouveautés montrées par « Voir plus » dans l'annonce de mise à jour.
 *
 * À chaque mise en ligne visible par les professionnels : ajouter une entrée
 * EN TÊTE, avec un identifiant neuf. Des phrases courtes, du point de vue de
 * l'utilisateur, sans terme technique. Une correction invisible n'a pas besoin
 * d'entrée : l'annonce s'affiche alors sans « Voir plus ».
 */
export type ReleaseNote = { id: string; items: string[] };

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    id: "2026-12-24-retours",
    items: [
      "Tablette : touchez un créneau libre de l’agenda pour créer un rendez-vous ou le bloquer. Les fenêtres ne bougent plus pendant la saisie.",
      "Nouveau rendez-vous : l’animal choisi amène sa prestation, sa durée et le lieu possible.",
      "Déplacer un rendez-vous : vous choisissez à chaque fois de prévenir ou non le client par e-mail.",
      "Agenda : une couleur par prestation, dans Affichage, Couleurs, « Voir plus ». Les lignes de la grille sont de retour, à l’intervalle de votre choix.",
      "Demande avec plusieurs horaires : chacun s’ouvre dans l’agenda avec « Voir sur l’agenda ».",
      "Fiche client : un bouton pour copier le téléphone, l’e-mail ou l’adresse, et le rappel programmé s’affiche aussitôt.",
      "Accueil sur téléphone et tablette : le planning du jour, comme sur l’ordinateur.",
      "Page de réservation : des icônes cabinet et domicile devant vos horaires.",
    ],
  },
  {
    id: "2026-12-23-teckel",
    items: [
      "Nouvelle demande de rendez-vous : le teckel du logo arrive en courant, s’arrête le temps de lire sa banderole, puis repart. Cliquez dessus pour ouvrir la demande.",
    ],
  },
  {
    id: "2026-12-23-statistiques",
    items: [
      "Statistiques : une page plus claire, en trois onglets, Activité, Clients et Animaux.",
      "Le montant prévu en fin de mois, avec vos rendez-vous à venir.",
      "Ce que rapporte une heure de chaque prestation, et vos jours et heures les plus chargés.",
      "Les animaux que vous n’avez pas revus depuis plus d’un an.",
    ],
  },
  {
    id: "2026-12-23-agenda-fiches",
    items: [
      "Agenda sur ordinateur : un affichage plus clair, le même que sur tablette.",
      "Agenda en vue Mois : cliquez sur un jour pour l’ouvrir, ou sur un rendez-vous pour voir sa fiche.",
      "Fiche d’un rendez-vous : l’heure en grand, un petit plan de l’adresse et des boutons plus faciles à distinguer.",
      "« Voir sur la carte » : depuis un rendez-vous, un client ou un animal, la carte s’ouvre au bon endroit.",
      "Ordinateur : le bouton « + » est le même que sur téléphone et tablette.",
    ],
  },
  {
    id: "2026-12-22-chiffres-justes",
    items: [
      "Statistiques : le mois en cours se compare à la même date du mois précédent, et toutes les espèces apparaissent.",
      "Nouveaux clients : l’accueil et les statistiques comptent pareil, à partir de la première séance.",
      "Météo : c’est bien celle de votre cabinet.",
      "Nouveau rendez-vous : s’il ne reste plus d’heure libre aujourd’hui, l’heure proposée n’est plus une heure déjà passée.",
    ],
  },
  {
    id: "2026-12-22-ma-journee",
    items: [
      "Téléphone et tablette : vos rendez-vous d’aujourd’hui et de demain restent lisibles sans réseau. À activer dans Mon compte, « Garder ma journée sur cet appareil ».",
    ],
  },
  {
    id: "2026-12-22-connexion",
    items: [
      "Connexion : vous restez connecté tant que vous utilisez le logiciel. Il faut se reconnecter après 7 jours sans visite, et au bout de 30 jours dans tous les cas.",
    ],
  },
  {
    id: "2026-12-22-application",
    items: [
      "Téléphone et tablette : 1002 Pattes s’installe sur l’écran d’accueil et s’ouvre en plein écran. Touchez « Plus », ou votre compte sur tablette, puis « Installer l’application ».",
    ],
  },
  {
    id: "2026-12-22-cloche-menus",
    items: [
      "Téléphone et tablette : la cloche porte un simple point. Le nombre sur le « + » est celui des demandes à traiter.",
      "Les menus s’ouvrent en douceur, sans texte qui bouge.",
    ],
  },
  {
    id: "2026-12-22-affichage-doigt",
    items: [
      "Carte des clients sur téléphone : la liste ouverte n’est plus recouverte par les boutons de la carte.",
      "Téléphone et tablette : changer de page et ouvrir le « + » se font sans clignotement.",
    ],
  },
  {
    id: "2026-12-22-telephone-tablette",
    items: [
      "Téléphone et tablette : tout le logiciel est repensé pour le doigt, avec une barre du bas, un seul bouton « + » et le reste dans « Plus ».",
      "Agenda au doigt : glissez pour changer de jour, tenez un rendez-vous pour le déplacer. Une confirmation est toujours demandée.",
      "Tablette : la liste et la fiche côte à côte, pour les clients comme pour les demandes.",
      "Le retour du téléphone ferme d’abord la fenêtre ouverte, sans quitter la page.",
      "Statistiques sur téléphone : les montants ne sont plus coupés à droite.",
    ],
  },
  {
    id: "2026-12-22-horaires",
    items: ["Page de réservation : les horaires au cabinet et à domicile s’affichent séparément quand ils sont différents."],
  },
  {
    id: "2026-12-22-secteurs",
    items: [
      "Secteurs : une intervention répétée tient sur une seule fiche, avec toutes ses dates.",
      "Secteurs : « Prioritaire » et « Secteur exclusif » se voient d’un coup d’œil, et la carte s’ouvre sur tous vos secteurs.",
      "Menu : Secteurs et Carte des clients sont rangés dans « Déplacements ».",
    ],
  },
  {
    id: "2026-12-21-agenda-telephone",
    items: [
      "Agenda sur téléphone et tablette : la semaine entière tient à l’écran, le mois s’affiche en couleurs.",
      "Un bouton « + » dans l’agenda : nouveau rendez-vous, créneau bloqué, demandes à traiter.",
    ],
  },
  {
    id: "2026-12-21-themes",
    items: [
      "Huit nouveaux thèmes de couleurs, en clair et en sombre (Paramètres, Apparence).",
      "Menus et fenêtres : ouverture plus douce, sans déformation du texte.",
      "Une mise à jour n’interrompt plus votre saisie.",
    ],
  },
];

/** Ce qui est arrivé depuis la version de l'onglet ouvert, du plus récent au plus ancien. */
export function newItemsSince(notes: ReleaseNote[], releaseId: string | null): string[] {
  const known = notes.findIndex((note) => note.id === releaseId);
  return (known === -1 ? notes.slice(0, 1) : notes.slice(0, known)).flatMap((note) => note.items);
}
