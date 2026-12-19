"use client";

import { useState, type FormEvent } from "react";
import { Card } from "@/components/ui/card";
import { Field, ImagePicker, SectionTitle, Toggle, inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import type { ProfileSettings } from "@/data/settings";
import { BookingLinkCard } from "@/components/settings/booking-link-card";

type PublicProfileSettingsTabProps = {
  value: ProfileSettings;
  saving?: boolean;
  canEdit?: boolean;
  /** Éditeur de page ouvert : l'adresse et les horaires s'y affichent ou s'y masquent. */
  sectionsInEditor?: boolean;
  onSave: (value: ProfileSettings) => void;
};

/**
 * Les champs de ce formulaire, et eux seuls : « Mon cabinet », dans une
 * autre section des Paramètres, enregistre les autres. Chacun n'envoie que les siens, pour ne pas
 * rétablir ce que l'autre vient d'enregistrer.
 */
export const PUBLIC_PROFILE_FIELDS = [
  "slug", "coverPicture", "tagline", "cabinetName", "acceptedPayments", "website", "facebook", "instagram", "linkedin",
  "cabinetInstructions", "parkingInformation", "accessibilityInformation",
  "showPhonePublicly", "showAddressPublicly", "showHoursPublicly", "showSocialsPublicly", "showPaymentsPublicly",
] as const satisfies readonly (keyof ProfileSettings)[];

export type PublicProfileFields = Pick<ProfileSettings, (typeof PUBLIC_PROFILE_FIELDS)[number]>;

export function publicProfileFieldsOf(profile: ProfileSettings): PublicProfileFields {
  return Object.fromEntries(PUBLIC_PROFILE_FIELDS.map((key) => [key, profile[key]])) as PublicProfileFields;
}

export function PublicProfileSettingsTab({ value, saving = false, canEdit = true, sectionsInEditor = false, onSave }: PublicProfileSettingsTabProps) {
  const [draft, setDraft] = useState(value);

  function update<K extends keyof ProfileSettings>(key: K, next: ProfileSettings[K]) {
    setDraft((current) => ({ ...current, [key]: next }));
  }

  function updateText<K extends keyof ProfileSettings>(key: K, next: string) {
    update(key, (next.trim() ? next : null) as ProfileSettings[K]);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(draft);
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {!canEdit ? (
        <div role="status" className="rounded-2xl border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm font-bold text-animeo-warning">Vous n’avez pas la permission de modifier les paramètres publics. Contactez un administrateur.</div>
      ) : null}
      <fieldset disabled={!canEdit} className="space-y-6 disabled:opacity-60">
        <BookingLinkCard slug={draft.slug} savedSlug={value.slug} onSlugChange={(next) => update("slug", next)} />
        <Card className="p-5 sm:p-6">
          <SectionTitle title="Profil public" description="Ce qui apparaît en haut de votre page de réservation, en plus de votre photo, de votre nom et de votre présentation, réglés dans « Mon cabinet »." />
          <div className="mb-6">
            <ImagePicker label="Photo de couverture" value={draft.coverPicture ?? ""} onChange={(next) => update("coverPicture", next || null)} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <Field label="Phrase d’accroche" hint="Très courte, affichée juste sous votre nom (ex. « Ostéopathe animalier diplômée et certifiée »).">
                <input value={draft.tagline ?? ""} onChange={(event) => updateText("tagline", event.target.value)} className={inputClassName} maxLength={140} />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label="Nom du cabinet" hint="Affiché au-dessus de l’adresse, ex. « Centre Rivada ». Laissez vide s’il n’y en a pas.">
                <input value={draft.cabinetName ?? ""} onChange={(event) => updateText("cabinetName", event.target.value)} className={inputClassName} />
              </Field>
            </div>
            <Field label="Moyens de paiement acceptés"><input value={draft.acceptedPayments ?? ""} onChange={(event) => updateText("acceptedPayments", event.target.value)} className={inputClassName} placeholder="Ex. Chèque, espèces ou virement" /></Field>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <SectionTitle title="Réseaux et liens" />
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Site internet"><input type="text" inputMode="url" autoComplete="url" value={draft.website ?? ""} onChange={(event) => updateText("website", event.target.value)} className={inputClassName} placeholder="https://…" /></Field>
            <Field label="Facebook"><input type="text" inputMode="url" autoComplete="url" value={draft.facebook ?? ""} onChange={(event) => updateText("facebook", event.target.value)} className={inputClassName} placeholder="https://facebook.com/…" /></Field>
            <Field label="Instagram"><input type="text" inputMode="url" autoComplete="url" value={draft.instagram ?? ""} onChange={(event) => updateText("instagram", event.target.value)} className={inputClassName} placeholder="https://instagram.com/…" /></Field>
            <Field label="LinkedIn"><input type="text" inputMode="url" autoComplete="url" value={draft.linkedin ?? ""} onChange={(event) => updateText("linkedin", event.target.value)} className={inputClassName} placeholder="https://linkedin.com/in/…" /></Field>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <SectionTitle title="Informations pratiques du cabinet" description="Affichées sous l’adresse, uniquement si renseignées." />
          <div className="grid gap-4">
            <Field label="Instructions d’accès"><textarea value={draft.cabinetInstructions ?? ""} onChange={(event) => updateText("cabinetInstructions", event.target.value)} className={textareaClassName} placeholder="Ex. 2e étage, interphone au nom de…" /></Field>
            <Field label="Stationnement"><textarea value={draft.parkingInformation ?? ""} onChange={(event) => updateText("parkingInformation", event.target.value)} className={textareaClassName} placeholder="Ex. Parking gratuit devant le cabinet" /></Field>
            <Field label="Accessibilité"><textarea value={draft.accessibilityInformation ?? ""} onChange={(event) => updateText("accessibilityInformation", event.target.value)} className={textareaClassName} placeholder="Ex. Accès de plain-pied, PMR" /></Field>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <SectionTitle title="Ce qui est visible publiquement" description={sectionsInEditor ? "Une information reste masquée si elle n’est pas renseignée. L’adresse et les horaires s’affichent ou se masquent dans « Mise en page », avec l’œil de leur section." : "Une information reste masquée si elle n’est pas renseignée, même si l’affichage est activé ici."} />
          <div className="flex flex-wrap gap-3">
            <Toggle checked={draft.showPhonePublicly} onChange={(checked) => update("showPhonePublicly", checked)} label="Afficher mon téléphone" />
            {sectionsInEditor ? null : <>
              <Toggle checked={draft.showAddressPublicly} onChange={(checked) => update("showAddressPublicly", checked)} label="Afficher mon adresse" />
              <Toggle checked={draft.showHoursPublicly} onChange={(checked) => update("showHoursPublicly", checked)} label="Afficher mes horaires" />
            </>}
            <Toggle checked={draft.showSocialsPublicly} onChange={(checked) => update("showSocialsPublicly", checked)} label="Afficher mes réseaux" />
            <Toggle checked={draft.showPaymentsPublicly} onChange={(checked) => update("showPaymentsPublicly", checked)} label="Afficher mes moyens de paiement" />
          </div>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer les modifications"}</Button>
        </div>
      </fieldset>
    </form>
  );
}
