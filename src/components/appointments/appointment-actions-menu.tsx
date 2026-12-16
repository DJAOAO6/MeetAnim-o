/**
 * Les gestes possibles sur un rendez-vous, partagés par la fenêtre de
 * gestion, sa fiche et l'aperçu de l'agenda.
 *
 * Le menu « ⋯ » de chaque ligne a disparu avec la refonte de la fenêtre
 * (chantier 8, phase 2) : les lignes n'ont plus qu'« Agenda », et les
 * gestes passent par la fiche (son pied et son propre menu « ⋯ »).
 */
export type AppointmentAction =
  | "edit"
  | "confirm"
  | "complete"
  | "absent"
  | "cancel"
  | "decline"
  | "reschedule"
  | "duplicate"
  | "openClient"
  | "openAnimal";
