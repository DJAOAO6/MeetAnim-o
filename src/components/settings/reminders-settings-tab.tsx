"use client";

import { useState, type FormEvent } from "react";
import { Card } from "@/components/ui/card";
import { Field, SectionTitle, Toggle, inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import type { ReminderSettings } from "@/data/settings";

// Aperçu illustratif (comme "Marie"/"Luna" ci-dessous) : dérivé de
// NEXT_PUBLIC_APP_URL plutôt qu'un domaine fictif, pour rester cohérent avec
// le vrai lien substitué à l'envoi (reminder-modal.tsx).
const previewAppOrigin = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/^https?:\/\//, "");

export function RemindersSettingsTab({ value, slug, onSave }: { value: ReminderSettings; slug: string; onSave: (value: ReminderSettings) => void }) {
  const [draft, setDraft] = useState(value);
  const preview = draft.messageTemplate
    .replaceAll("[Prénom]", "Marie")
    .replaceAll("[Durée]", draft.defaultDelay === "Aucun" ? "quelques mois" : draft.defaultDelay)
    .replaceAll("[Animal]", "Luna")
    .replaceAll("[Lien de réservation]", `${previewAppOrigin}/reserver/${slug}`);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(draft);
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card className="p-5 sm:p-6">
        <SectionTitle title="Rappels après consultation" description="Le délai choisi ici sert de valeur générale ; chaque prestation peut conserver son propre délai." />
        <div className="max-w-md"><Field label="Rappel proposé par défaut"><select value={draft.defaultDelay} onChange={(event) => setDraft((current) => ({ ...current, defaultDelay: event.target.value as ReminderSettings["defaultDelay"] }))} className={inputClassName}><option>3 mois</option><option>6 mois</option><option>12 mois</option><option>Aucun</option></select></Field></div>
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <Field label="Modèle de message éditable"><textarea value={draft.messageTemplate} onChange={(event) => setDraft((current) => ({ ...current, messageTemplate: event.target.value }))} className={`${textareaClassName} min-h-64`} /></Field>
          <div><p className="mb-2 text-sm font-bold text-animeo-dark">Aperçu du message</p><div className="min-h-64 whitespace-pre-wrap rounded-2xl bg-animeo-soft p-5 text-sm leading-6 text-animeo-dark">{preview}</div></div>
        </div>
        <p className="mt-4 text-xs text-animeo-muted">Ce modèle pré-remplit le message proposé lors de l’envoi d’un rappel depuis la page Relances — vous pourrez toujours l’ajuster avant chaque envoi.</p>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle title="Rappel avant rendez-vous" description="Un e-mail rappelle au client son rendez-vous confirmé, au délai choisi." />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <Toggle checked={draft.appointmentReminderEnabled} onChange={(checked) => setDraft((current) => ({ ...current, appointmentReminderEnabled: checked }))} label={draft.appointmentReminderEnabled ? "Rappel automatique activé" : "Rappel automatique désactivé"} />
          {draft.appointmentReminderEnabled ? <div className="w-full sm:max-w-xs"><Field label="Délai"><select value={draft.appointmentReminderDelay} onChange={(event) => setDraft((current) => ({ ...current, appointmentReminderDelay: event.target.value as ReminderSettings["appointmentReminderDelay"] }))} className={inputClassName}><option>24 heures avant</option><option>48 heures avant</option></select></Field></div> : null}
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle title="Récap de votre journée du lendemain" description="La veille au soir, vous recevez par e-mail la liste de vos séances confirmées du lendemain, dans l’ordre, avec le lieu et le téléphone de chaque client. Rien n’est envoyé les soirs sans séance le lendemain." />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <Toggle checked={draft.dailyDigestEnabled} onChange={(checked) => setDraft((current) => ({ ...current, dailyDigestEnabled: checked }))} label={draft.dailyDigestEnabled ? "Récap du soir activé" : "Récap du soir désactivé"} />
          {draft.dailyDigestEnabled ? (
            <div className="w-full sm:max-w-xs">
              <Field label="Heure d’envoi">
                <select value={draft.dailyDigestHour} onChange={(event) => setDraft((current) => ({ ...current, dailyDigestHour: Number(event.target.value) }))} className={inputClassName}>
                  {[17, 18, 19, 20, 21, 22].map((hour) => <option key={hour} value={hour}>{hour} h</option>)}
                </select>
              </Field>
            </div>
          ) : null}
        </div>
        <p className="mt-3 text-xs text-animeo-muted">Envoyé à l’adresse e-mail de votre profil professionnel.</p>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle title="Rendez-vous passés" description="Une fois l’heure de fin passée, un rendez-vous confirmé devient « réalisé », et sa consultation est ajoutée au dossier de l’animal — comme avec le bouton « Consultation réalisée »." />
        <Toggle
          checked={draft.autoCompleteAppointments}
          onChange={(checked) => setDraft((current) => ({ ...current, autoCompleteAppointments: checked }))}
          label="Marquer automatiquement comme réalisés les rendez-vous confirmés une fois passés"
        />
        <ul className="mt-3 space-y-1 text-xs text-animeo-muted">
          <li>Vous pouvez toujours repasser un rendez-vous en « annulé » si le client était absent : sa consultation est alors retirée.</li>
          <li>Le passage se fait dans l’heure qui suit la fin du rendez-vous. Les demandes en attente ne sont jamais concernées.</li>
          <li>Les rendez-vous terminés avant l’activation ne sont pas modifiés.</li>
        </ul>
      </Card>

      <div className="flex justify-end"><Button type="submit">Enregistrer les rappels</Button></div>
    </form>
  );
}
