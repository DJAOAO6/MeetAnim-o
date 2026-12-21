"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, BellRing, CalendarCheck2, MailCheck, Moon } from "lucide-react";
import { Field, Toggle, inputClassName } from "@/components/settings/settings-fields";
import { SaveBar, SettingsBlock } from "@/components/settings/settings-blocks";
import type { ReminderSettings, ServiceSettings } from "@/data/settings";
import { AppointmentReminderRules } from "@/components/settings/appointment-reminder-rules";
import { reminderRulesOf } from "@/lib/appointment-reminders";
import { FollowUpRules } from "@/components/settings/follow-up-rules";
import { followUpRulesOf } from "@/lib/follow-up-rules";

// Aperçu illustratif (comme "Marie"/"Luna" ci-dessous) : dérivé de
// NEXT_PUBLIC_APP_URL plutôt qu'un domaine fictif, pour rester cohérent avec
// le vrai lien substitué à l'envoi (reminder-modal.tsx).
const previewAppOrigin = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/^https?:\/\//, "");

export function RemindersSettingsTab({ value, slug, services, saving = false, onOpenServices, onDirtyChange, onSave }: {
  value: ReminderSettings;
  slug: string;
  services: ServiceSettings[];
  saving?: boolean;
  onOpenServices: () => void;
  /** Prévient la page : changer de rubrique demande alors confirmation. */
  onDirtyChange?: (dirty: boolean) => void;
  onSave: (value: ReminderSettings) => void;
}) {
  const [draft, setDraft] = useState(value);
  const dirty = JSON.stringify(draft) !== JSON.stringify(value);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  // Les prestations qui ne suivent pas le délai général, avec le leur.
  const exceptions = services.filter((service) => service.suggestedReminder !== "Délai général");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(draft);
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <SettingsBlock icon={MailCheck} title="Relances après séance" description="Des e-mails pour proposer un nouveau rendez-vous quelques mois après une séance, par exemple à 6 mois puis à 12 mois. Elles s’arrêtent dès que le client reprend rendez-vous pour son animal.">
        <div className="mb-4">
          <Toggle checked={draft.followUpAutoSend !== false} onChange={(checked) => setDraft((current) => ({ ...current, followUpAutoSend: checked }))} label={draft.followUpAutoSend !== false ? "Envoi automatique activé" : "Envoi automatique désactivé : vous envoyez depuis Relances"} />
        </div>
        <FollowUpRules rules={draft.followUpRules ?? followUpRulesOf(draft)} bookingOrigin={previewAppOrigin} slug={slug} onChange={(rules) => setDraft((current) => ({ ...current, followUpRules: rules }))} />
        <div className="mt-4 rounded-lg bg-animeo-bg p-4 text-sm text-animeo-text" data-testid="follow-up-inheritance">
          <p className="font-semibold text-animeo-dark">Ces délais valent pour toutes vos prestations{exceptions.length > 0 ? ", sauf :" : "."}</p>
          {exceptions.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {exceptions.map((service) => (
                <li key={service.id}>{service.name} : <span className="font-semibold">{service.suggestedReminder === "Aucun" ? "aucune relance" : `première relance à ${service.suggestedReminder}`}</span></li>
              ))}
            </ul>
          ) : null}
          <button type="button" onClick={onOpenServices} className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-animeo underline underline-offset-2">
            Régler une prestation à part<ArrowRight aria-hidden="true" className="h-4 w-4" />
          </button>
          <p className="text-xs text-animeo-muted">Les relances déjà en attente gardent leur date : un nouveau délai vaut pour les prochaines séances.</p>
        </div>
      </SettingsBlock>

      <SettingsBlock icon={BellRing} title="Rappels avant rendez-vous" description="Des e-mails envoyés automatiquement avant chaque rendez-vous confirmé. Ajoutez-en plusieurs (par exemple 2 jours avant puis la veille), au client ou à vous-même, avec un mot si vous le souhaitez.">
        <AppointmentReminderRules rules={draft.appointmentReminderRules ?? reminderRulesOf(draft)} onChange={(rules) => setDraft((current) => ({ ...current, appointmentReminderRules: rules }))} />
        <p className="mt-3 text-xs text-animeo-muted">Si un rendez-vous est pris trop tard pour un rappel lointain, seul le plus proche part : pas deux rappels d’un coup.</p>
      </SettingsBlock>

      <SettingsBlock icon={Moon} title="Récap de votre journée du lendemain" description="La veille au soir, vous recevez par e-mail la liste de vos séances confirmées du lendemain, dans l’ordre, avec le lieu et le téléphone de chaque client. Rien n’est envoyé les soirs sans séance le lendemain.">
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
      </SettingsBlock>

      <SettingsBlock icon={CalendarCheck2} title="Rendez-vous passés" description="Une fois l’heure de fin passée, un rendez-vous confirmé devient « réalisé », et sa consultation est ajoutée au dossier de l’animal — comme avec le bouton « Consultation réalisée ».">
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
      </SettingsBlock>

      <SaveBar dirty={dirty} saving={saving} label="Enregistrer les rappels" hint="Appliqué aux prochains envois." onCancel={() => setDraft(value)} />
    </form>
  );
}
