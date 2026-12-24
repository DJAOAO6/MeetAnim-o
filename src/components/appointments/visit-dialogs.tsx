"use client";

import { ChoiceModal } from "@/components/ui/choice-modal";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { useAppointments } from "@/components/appointments/appointments-context";
import { frenchList } from "@/lib/visit-group";
import { notify } from "@/lib/notify";
import type { Appointment } from "@/data/appointments";
import { deNom } from "@/lib/format";

/**
 * Visites multi-animaux dans l'agenda (chantier C6) : les rendez-vous d'une
 * même visite se déplacent et s'annulent ensemble par défaut, ou un seul,
 * qui quitte alors la visite.
 */

/** Les rendez-vous de la visite de ce rendez-vous (lui compris), dans l'ordre ; vide s'il est seul. */
export function useVisitMembers(appointment: Pick<Appointment, "id" | "visitGroupId" | "date"> | null | undefined): Appointment[] {
  const { appointments } = useAppointments();
  if (!appointment?.visitGroupId) return [];
  const members = appointments
    .filter((item) => item.visitGroupId === appointment.visitGroupId && item.date === appointment.date && item.status !== "cancelled")
    .sort((a, b) => a.start.localeCompare(b.start));
  return members.length > 1 ? members : [];
}

/**
 * Annuler un rendez-vous. Seul : la confirmation habituelle. Dans une
 * visite : toute la visite (par défaut), ou seulement celui-ci.
 */
export function CancelAppointmentDialog({ appointment, title, message, confirmLabel, onCancelled, onClose }: {
  appointment: Appointment;
  title: string;
  message: string;
  confirmLabel: string;
  onCancelled: () => void;
  onClose: () => void;
}) {
  const { updateAppointmentStatus, cancelVisit, cancelVisitMember } = useAppointments();
  const members = useVisitMembers(appointment);
  const wasRequest = appointment.status === "pending";

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    onClose();
    const result = await action();
    if (!result.ok) return void notify.error(result.error ?? "Une erreur est survenue.");
    notify.success(success);
    onCancelled();
  }

  if (members.length === 0 || !appointment.visitGroupId) {
    return (
      <ConfirmModal
        title={title}
        message={message}
        confirmLabel={confirmLabel}
        cancelLabel="Garder"
        onConfirm={() => run(() => updateAppointmentStatus(appointment.id, "cancelled"), wasRequest ? "Demande refusée — le créneau est de nouveau libre." : "Rendez-vous annulé — le créneau est de nouveau libre.")}
        onClose={onClose}
      />
    );
  }

  const visitGroupId = appointment.visitGroupId;
  const names = frenchList(members.map((member) => member.animalName));
  return (
    <ChoiceModal
      title="Annuler la visite ?"
      message={`${names} (${appointment.clientName}) sont vus à la suite à partir de ${members[0].start}. Les rendez-vous restent dans l’historique, et le client est prévenu une seule fois.`}
      choices={[
        { label: "Annuler toute la visite", tone: "danger", onSelect: () => run(() => cancelVisit(visitGroupId), `Visite annulée (${names}).`) },
        { label: `Seulement le rendez-vous ${deNom(appointment.animalName)}`, onSelect: () => run(() => cancelVisitMember(appointment.id), `Rendez-vous ${deNom(appointment.animalName)} annulé, il quitte la visite.`) },
      ]}
      cancelLabel="Garder"
      onClose={onClose}
    />
  );
}
