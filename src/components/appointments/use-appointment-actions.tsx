"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { useConfirm } from "@/components/ui/confirm-provider";
import { completeAppointmentAction, type SuggestedReminder } from "@/lib/appointments-actions";
import { saveReminderAction } from "@/lib/reminders-actions";
import { notify } from "@/lib/notify";
import type { Appointment } from "@/data/appointments";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { hasModule } from "@/lib/modules";
import { appointmentLabels } from "@/components/appointments/appointment-labels";

/**
 * Les deux actions de fin de consultation, partagées par la fiche de
 * l'agenda (AppointmentSummary) et par celle du centre de gestion
 * (AppointmentDetailsPanel).
 *
 * Elles sont ici pour une raison précise : « Consultation réalisée » n'est
 * pas un simple changement de statut. completeAppointmentAction crée aussi la
 * consultation dans le dossier de l'animal et propose un rappel à la bonne
 * échéance. Les recopier dans un second écran aurait donné deux versions
 * d'un même geste, dont une aurait fini par diverger.
 */
/** Question posée avant de marquer une consultation comme réalisée (agenda, listes, tournée). */
export function completionConfirmation(animalName: string, clientName: string) {
  return {
    title: "Marquer comme terminé ?",
    message: `${animalName} (${clientName}) : la consultation sera ajoutée au dossier de l’animal.`,
    confirmLabel: appointmentLabels.complete,
    destructive: false,
  };
}

export function useAppointmentActions(onDone: () => void) {
  const router = useRouter();
  const confirm = useConfirm();
  const [completing, setCompleting] = useState(false);
  // Le rendez-vous est retenu avec la proposition : le rappel porte son nom
  // de client, et la fenêtre peut avoir changé de sélection entre-temps.
  const [reminderPrompt, setReminderPrompt] = useState<{ suggestion: SuggestedReminder; appointment: Appointment } | null>(null);
  // Les rappels sont un module : sans lui, pas de proposition de rappel en
  // fin de rendez-vous.
  const modules = useCurrentUser()?.modules ?? [];

  async function complete(appointment: Appointment) {
    if (completing) return;
    // Demande de Loïc (2026-12-08) : pas de consultation réalisée sur un seul
    // clic, le geste crée la consultation au dossier de l'animal.
    if (!(await confirm(completionConfirmation(appointment.animalName, appointment.clientName)))) return;
    setCompleting(true);
    const result = await completeAppointmentAction(appointment.id);
    setCompleting(false);
    if (!result.ok) { notify.error(result.error); return; }

    notify.success("Consultation marquée comme réalisée.");
    // Le rappel se propose avant de refermer : c'est le seul moment où l'on
    // sait quelle prestation vient d'être faite, donc à quelle échéance
    // reproposer un rendez-vous.
    if (result.suggestedReminder && hasModule(modules, "REMINDERS")) { setReminderPrompt({ suggestion: result.suggestedReminder, appointment }); return; }
    router.refresh();
    onDone();
  }

  async function confirmReminder() {
    if (!reminderPrompt) return;
    const { clientId, animalId, delay, dueDate } = reminderPrompt.suggestion;
    setReminderPrompt(null);
    const result = await saveReminderAction({ clientId, animalId, dueDate, delay, note: "" });
    if (!result.ok) notify.error(result.error);
    else notify.success(`Rappel programmé dans ${delay}.`);
    router.refresh();
    onDone();
  }

  function declineReminder() {
    setReminderPrompt(null);
    router.refresh();
    onDone();
  }

  const reminderDialog = reminderPrompt ? (
    <ConfirmModal
      title="Programmer un rappel ?"
      message={`Proposer un nouveau rendez-vous à ${reminderPrompt.appointment.clientName} dans ${reminderPrompt.suggestion.delay}, à partir de la prestation d'aujourd'hui.`}
      confirmLabel={`Programmer dans ${reminderPrompt.suggestion.delay}`}
      cancelLabel="Non merci"
      destructive={false}
      onConfirm={confirmReminder}
      onClose={declineReminder}
    />
  ) : null;

  return { complete, completing, reminderDialog };
}
