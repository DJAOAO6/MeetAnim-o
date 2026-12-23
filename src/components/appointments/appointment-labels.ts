/**
 * Un seul mot par geste sur un rendez-vous (refonte de la gestion des
 * rendez-vous, phase 1, décision de Loïc du 2026-12-16). La fenêtre, la
 * fiche, le menu « ⋯ », le panneau de l'agenda, la cloche et l'accueil lisent
 * ces libellés ici : écrire un geste en dur ailleurs, c'est réintroduire
 * « Décaler » à côté de « Déplacer ».
 *
 * Disparus : « Décaler », « Répondre », « Consultation réalisée »,
 * « Accepter » seul (sauf dans le bloc « À traiter », avec aria-label complet).
 */
export const appointmentLabels = {
  /** Demande en attente. */
  acceptRequest: "Accepter la demande",
  proposeOtherTime: "Proposer un autre horaire",
  declineRequest: "Refuser la demande",
  chooseTime: "Choisir l’horaire",
  /** Rendez-vous confirmé. */
  move: "Déplacer",
  edit: "Modifier",
  complete: "Marquer comme terminé",
  cancel: "Annuler le rendez-vous",
  /** Autres gestes. */
  duplicate: "Dupliquer",
  noShow: "Client absent — annuler",
  clientRecord: "Fiche client",
  animalRecord: "Fiche animal",
  call: "Appeler",
  showOnAgenda: "Voir sur l’agenda",
  showOnMap: "Voir sur la carte",
  /** Rendez-vous passé (terminé ou annulé) : un nouveau, sur le même modèle. */
  resume: "Reprendre un rendez-vous",
  /**
   * Formes courtes, seulement dans le bloc « À traiter » et les lignes de la
   * liste, où le nom de l'animal est juste à côté ; leur aria-label reste
   * complet (« Accepter la demande d’Élodie »).
   */
  acceptShort: "Accepter",
  declineShort: "Refuser",
  agendaShort: "Agenda",
} as const;

/**
 * Confirmation d'un changement d'horaire (glisser dans l'agenda, formulaire) :
 * un rendez-vous confirmé se déplace ; pour une demande, on propose un autre
 * horaire au client.
 */
export function moveConfirmCopy(status: string): { title: string; confirmLabel: string } {
  return status === "pending"
    ? { title: "Proposer cet horaire ?", confirmLabel: appointmentLabels.proposeOtherTime }
    : { title: "Déplacer ce rendez-vous ?", confirmLabel: appointmentLabels.move };
}
