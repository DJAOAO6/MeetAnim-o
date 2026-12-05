"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useUnsavedChangesWarning } from "@/components/ui/unsaved-changes-warning";
import type { Reminder } from "@/data/reminders";

type ReminderModalProps = {
  reminder: Reminder;
  professionalSlug: string;
  // Modèle réglé dans Paramètres > Rappels (RemindersSettingsTab), avec les
  // mêmes jetons [Prénom]/[Durée]/[Animal]/[Lien de réservation] que son
  // aperçu — avant ce chantier, ce réglage n'avait aucun effet ici, ce
  // formulaire construisait son propre texte figé en dur.
  messageTemplate: string;
  sending: boolean;
  onClose: () => void;
  onSend: (reminder: Reminder, message: string) => void;
};

export function ReminderModal({ reminder, professionalSlug, messageTemplate, sending, onClose, onSend }: ReminderModalProps) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const bookingUrl = `${appUrl}/reserver/${professionalSlug}`;
  const initialMessage = messageTemplate
    .replaceAll("[Prénom]", reminder.clientFirstName)
    .replaceAll("[Durée]", reminder.delay)
    .replaceAll("[Animal]", reminder.animalName)
    .replaceAll("[Lien de réservation]", bookingUrl);
  const [message, setMessage] = useState(initialMessage);
  const isDirty = message !== initialMessage;
  const { guard } = useUnsavedChangesWarning(isDirty);
  function guardedClose() {
    guard(onClose);
  }

  return (
    <Modal
      title="Envoyer un rappel"
      meta={`À ${reminder.clientName}, pour ${reminder.animalName} (${reminder.animalSpecies.toLowerCase()})`}
      description={`Rappel par email — le message sera envoyé à ${reminder.clientName}.`}
      onClose={guardedClose}
      size="md"
      footer={
        <>
          <Button variant="secondary" data-cancel onClick={guardedClose}>Annuler</Button>
          <Button onClick={() => onSend(reminder, message)} disabled={!message.trim() || sending || !reminder.clientEmail}>
            {sending ? "Envoi…" : "Envoyer le rappel"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="block">
          <span className="mb-2 block text-sm font-bold text-animeo-dark">Message</span>
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={10}
            className="w-full resize-y rounded-md border border-animeo-border-strong bg-animeo-surface p-3.5 text-sm leading-relaxed text-animeo-dark outline-none transition focus:border-animeo"
          />
        </label>

        {reminder.clientEmail ? (
          <p className="text-sm text-animeo-muted">Envoyé par e-mail à <span className="font-medium text-animeo-dark">{reminder.clientEmail}</span>.</p>
        ) : (
          <p role="alert" className="rounded-md bg-animeo-warning-soft px-3 py-2.5 text-sm font-medium text-animeo-warning">
            Aucune adresse e-mail n’est enregistrée pour {reminder.clientName} : ajoutez-la à sa fiche avant d’envoyer.
          </p>
        )}
      </div>
    </Modal>
  );
}
