"use client";

import { appointmentStatusLabels, type Appointment, type AppointmentStatus } from "@/data/appointments";

/**
 * Teintes des quatre statuts, définies une seule fois : le formulaire,
 * l'aperçu, la liste de gestion et la fiche détaillée doivent donner la même
 * couleur au même statut, sinon on doute de ce qu'on lit.
 *
 * La couleur ne porte jamais l'information seule — partout où ces classes
 * sont utilisées, le libellé du statut est écrit à côté.
 */
export function statusTone(status: AppointmentStatus, expired = false): { chip: string; dot: string } {
  // Demande expirée (sans réponse à temps) : grise, pas rouge — ce n'est pas
  // une annulation du professionnel (décision du 2026-12-16).
  if (status === "cancelled" && expired) return { chip: "bg-animeo-border-soft text-animeo-muted", dot: "bg-animeo-muted" };
  switch (status) {
    case "pending":
      return { chip: "bg-animeo-warning-soft text-animeo-warning", dot: "bg-animeo-accent" };
    case "confirmed":
      return { chip: "bg-animeo-positive-soft text-animeo-positive", dot: "bg-animeo-positive" };
    case "completed":
      return { chip: "bg-animeo-border-soft text-animeo-dark", dot: "bg-animeo-muted" };
    case "cancelled":
      return { chip: "bg-animeo-danger-soft text-animeo-danger", dot: "bg-animeo-danger" };
  }
}

/** Le libellé du statut affiché : « Expirée » pour une demande expirée. */
export function statusLabelOf(appointment: Pick<Appointment, "status" | "expired">): string {
  return appointment.status === "cancelled" && appointment.expired ? "Expirée" : appointmentStatusLabels[appointment.status];
}

/** Pastille de statut d'un rendez-vous : teinte et libellé, une seule source. */
export function statusBadgeOf(appointment: Pick<Appointment, "status" | "expired">): { label: string; chip: string; dot: string } {
  return { label: statusLabelOf(appointment), ...statusTone(appointment.status, appointment.expired) };
}
