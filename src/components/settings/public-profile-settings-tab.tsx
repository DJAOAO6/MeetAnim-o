"use client";

import { useState, type FormEvent } from "react";
import { Card } from "@/components/ui/card";
import { Field, ImagePicker, SectionTitle, Toggle, inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import type { ProfileSettings } from "@/data/settings";
import { BookingLinkCard } from "@/components/settings/booking-link-card";
import { PaymentMethodsField } from "@/components/settings/payment-methods-field";
import { PublicPageChecklist } from "@/components/settings/public-page-checklist";

type PublicProfileSettingsTabProps = {
  value: ProfileSettings;
  saving?: boolean;
  canEdit?: boolean;
  /** Éditeur de page ouvert : l'adresse et les horaires s'y affichent ou s'y masquent. */
  sectionsInEditor?: boolean;
  /** Ouvre « Mon cabinet » (adresse, accès), depuis la liste à compléter. */
  onOpenCabinet?: () => void;
  onSave: (value: ProfileSettings) => void;
};

/**
 * Les champs de ce formulaire, et eux seuls : « Mon cabinet », dans une
 * autre section des Paramètres, enregistre les autres. Chacun n'envoie que les siens, pour ne pas
 * rétablir ce que l'autre vient d'enregistrer.
 */
export const PUBLIC_PROFILE_FIELDS = [
  "slug", "photo", "logo", "coverPicture", "tagline", "bio", "paymentMethods", "acceptedPayments", "website", "facebook", "instagram", "linkedin",
  "showPhonePublicly", "showAddressPublicly", "showHoursPublicly", "showSocialsPublicly", "showPaymentsPublicly",
] as const satisfies readonly (keyof ProfileSettings)[];

export type PublicProfileFields = Pick<ProfileSettings, (typeof PUBLIC_PROFILE_FIELDS)[number]>;

export function publicProfileFieldsOf(profile: ProfileSettings): PublicProfileFields {
  return Object.fromEntries(PUBLIC_PROFILE_FIELDS.map((key) => [key, profile[key]])) as PublicProfileFields;
}

export function PublicProfileSettingsTab({ value, saving = false, canEdit = true, sectionsInEditor = false, onOpenCabinet, onSave }: PublicProfileSettingsTabProps) {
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
        <PublicPageChecklist profile={draft} onOpenCabinet={onOpenCabinet} />
        <BookingLinkCard slug={draft.slug} savedSlug={value.slug} onSlugChange={(next) => update("slug", next)} />
        <Card className="p-5 sm:p-6">
          <SectionTitle title="Votre présentation" description="Ce que vos clients voient en haut de votre page de réservation. Votre nom, votre métier et votre adresse viennent de « Mon cabinet »." />
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <div id="public-photo"><ImagePicker label="Photo" value={draft.photo} onChange={(next) => update("photo", next)} /></div>
            <ImagePicker label="Logo (facultatif)" value={draft.logo} onChange={(next) => update("logo", next)} shape="square" />
            <div id="public-cover"><ImagePicker label="Photo de couverture" value={draft.coverPicture ?? ""} onChange={(next) => update("coverPicture", next || null)} /></div>
          </div>
          <div className="grid gap-4">
            <div id="public-tagline"><Field label="Phrase d’accroche" hint="Très courte, affichée juste sous votre nom (ex. « Ostéopathe animalier diplômée et certifiée »).">
              <input value={draft.tagline ?? ""} onChange={(event) => updateText("tagline", event.target.value)} className={inputClassName} maxLength={140} />
            </Field></div>
            <div id="public-bio"><Field label="Présentation" hint="Quelques lignes sur votre approche, dans la partie « À propos » de votre page.">
              <textarea value={draft.bio} onChange={(event) => update("bio", event.target.value)} className={textareaClassName} />
            </Field></div>
            <div id="public-payments"><PaymentMethodsField methods={draft.paymentMethods} note={draft.acceptedPayments ?? ""} onMethodsChange={(next) => update("paymentMethods", next)} onNoteChange={(next) => updateText("acceptedPayments", next)} /></div>
          </div>
        </Card>

        <Card className="p-5 sm:p-6" id="public-links">
          <SectionTitle title="Réseaux et liens" />
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Site internet"><input type="text" inputMode="url" autoComplete="url" value={draft.website ?? ""} onChange={(event) => updateText("website", event.target.value)} className={inputClassName} placeholder="https://…" /></Field>
            <Field label="Facebook"><input type="text" inputMode="url" autoComplete="url" value={draft.facebook ?? ""} onChange={(event) => updateText("facebook", event.target.value)} className={inputClassName} placeholder="https://facebook.com/…" /></Field>
            <Field label="Instagram"><input type="text" inputMode="url" autoComplete="url" value={draft.instagram ?? ""} onChange={(event) => updateText("instagram", event.target.value)} className={inputClassName} placeholder="https://instagram.com/…" /></Field>
            <Field label="LinkedIn"><input type="text" inputMode="url" autoComplete="url" value={draft.linkedin ?? ""} onChange={(event) => updateText("linkedin", event.target.value)} className={inputClassName} placeholder="https://linkedin.com/in/…" /></Field>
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
