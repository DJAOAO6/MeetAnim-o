"use client";

import { useConfirm } from "@/components/ui/confirm-provider";
import type { Appointment } from "@/data/appointments";

const dayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/**
 * Refuser une demande ou annuler un rendez-vous : le client est prévenu et
 * le créneau se libère, sans retour possible. Toujours confirmé, d'où
 * qu'on le fasse (notification, agenda, gestionnaire).
 */
export function useConfirmCancellation() {
  const confirm = useConfirm();
  return (appointment: Pick<Appointment, "animalName" | "clientName" | "date" | "start" | "status">) => {
    const request = appointment.status === "pending";
    const day = dayFormatter.format(new Date(`${appointment.date.slice(0, 10)}T12:00:00`));
    return confirm({
      title: request ? "Refuser cette demande ?" : "Annuler ce rendez-vous ?",
      message: `${appointment.animalName} (${appointment.clientName}), le ${day} à ${appointment.start}. Le créneau redeviendra libre.`,
      confirmLabel: request ? "Refuser la demande" : "Annuler le rendez-vous",
      cancelLabel: request ? "Revenir" : "Garder",
    });
  };
}
