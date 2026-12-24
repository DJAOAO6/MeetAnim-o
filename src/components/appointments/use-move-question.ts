"use client";

import { moveConfirmCopy } from "@/components/appointments/appointment-labels";
import { useChoose, useConfirm } from "@/components/ui/confirm-provider";
import type { Appointment } from "@/data/appointments";

type Moved = Pick<Appointment, "status" | "clientName" | "clientHasEmail">;

/**
 * Déplacer un rendez-vous (demande de Pauline, 2026-12-24) : l'e-mail au
 * client n'est plus automatique, la question se pose à chaque fois. Sans
 * adresse e-mail connue, il n'y a rien à demander : la confirmation seule.
 * Une demande en attente garde son message : proposer un autre horaire,
 * c'est écrire au client.
 */
export function useMoveQuestion() {
  const confirm = useConfirm();
  const choose = useChoose();

  /** Confirmer le déplacement et choisir l'e-mail, en une seule question ; null : on ne déplace pas. */
  async function askMove(appointment: Moved, message: string): Promise<{ notify: boolean } | null> {
    const copy = moveConfirmCopy(appointment.status);
    if (appointment.status === "pending" || !appointment.clientHasEmail) {
      return (await confirm({ ...copy, message, destructive: false })) ? { notify: false } : null;
    }
    const answer = await choose({
      title: copy.title,
      message: `${message}\n\nPrévenir ${appointment.clientName} par e-mail ?`,
      choices: [
        { value: "notify", label: "Déplacer et prévenir par e-mail", tone: "primary" },
        { value: "silent", label: "Déplacer sans e-mail" },
      ],
    });
    return answer ? { notify: answer === "notify" } : null;
  }

  /** Déplacement déjà choisi (visite) : reste l'e-mail ; null : on renonce. */
  async function askNotify(appointment: Moved, message: string): Promise<boolean | null> {
    if (appointment.status === "pending" || !appointment.clientHasEmail) return false;
    const answer = await choose({
      title: "Prévenir le client ?",
      message: `${message}\n\nPrévenir ${appointment.clientName} par e-mail ?`,
      choices: [
        { value: "notify", label: "Déplacer et prévenir par e-mail", tone: "primary" },
        { value: "silent", label: "Déplacer sans e-mail" },
      ],
    });
    return answer ? answer === "notify" : null;
  }

  return { askMove, askNotify };
}
