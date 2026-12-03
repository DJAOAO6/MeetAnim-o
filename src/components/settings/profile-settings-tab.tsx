"use client";

import { ProfessionField, RegistrationNumberField } from "@/components/settings/profession-fields";
import { registrationNumberState, requiresRna, type VerificationStatus } from "@/lib/registration-number";
import { useState, type FormEvent } from "react";
import { Card } from "@/components/ui/card";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { Field, ImagePicker, SectionTitle, inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import type { GeocodedAddress } from "@/data/geocoding";
import type { ProfileSettings } from "@/data/settings";
import { hasCabinet, PRACTICE_MODES, visitsHomes } from "@/lib/practice-mode";
import { ServiceAreaFields, serviceAreaFields, serviceAreaUnconfirmed, type ServiceAreaDraft } from "@/components/settings/service-area-fields";
import { Check } from "lucide-react";

type ProfileSettingsTabProps = {
  value: ProfileSettings;
  /** Vérification du numéro RNA de l'espace : fige le numéro une fois vérifié. */
  verificationStatus: VerificationStatus;
  /** Espace configuré : le métier ne se modifie plus. */
  professionLocked: boolean;
  saving?: boolean;
  canEdit?: boolean;
  onSave: (value: ProfileSettings) => void;
};

function cleanSlug(value: string) {
  return value.toLocaleLowerCase("fr-FR").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// L'ancien préfixe "animeo.fr/" (jamais un domaine réel) et l'absence du
// segment "/reserver/" produisaient un lien copié qui ne menait nulle part.
// Dérivé de NEXT_PUBLIC_APP_URL — inliné au build, comme dans reminder-modal.tsx.
const fieldLabelClassName = "mb-2 block text-xs font-extrabold uppercase tracking-[0.11em] text-animeo-muted";

// Le protocole est gardé tel quel pour le lien copié et l'aperçu : forcé en
// « https:// », il donnait en local https://localhost:3000, qui ne répond pas.
const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const appOrigin = appUrl.replace(/^https?:\/\//, "");

export function ProfileSettingsTab({ value, verificationStatus, professionLocked, saving = false, canEdit = true, onSave }: ProfileSettingsTabProps) {
  const [draft, setDraft] = useState(value);
  // Secteur d'intervention : choisi par commune et rayon ; le texte public en est tiré.
  const [area, setArea] = useState<ServiceAreaDraft>({ label: value.serviceAreaLabel ?? "", latitude: value.serviceAreaLatitude, longitude: value.serviceAreaLongitude, radiusKm: value.serviceAreaLabel ? value.serviceAreaRadiusKm : 30 });
  const [copied, setCopied] = useState(false);
  const publicLinkPrefix = `${appOrigin}/reserver/`;
  const publicUrl = `${appUrl}/reserver/${draft.slug || "votre-nom"}`;

  function update<K extends keyof ProfileSettings>(key: K, next: ProfileSettings[K]) {
    setDraft((current) => ({ ...current, [key]: next }));
  }

  function applySelectedAddress(result: GeocodedAddress) {
    setDraft((current) => ({ ...current, address: result.label, postalCode: result.postcode, city: result.city }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Une commune tapée sans être choisie n'a pas de coordonnées : on attend.
    if (visitsHomes(draft.practiceMode) && serviceAreaUnconfirmed(area)) {
      document.getElementById("profile-area-from")?.focus();
      return;
    }
    onSave(visitsHomes(draft.practiceMode) ? { ...draft, ...serviceAreaFields(area) } : draft);
  }

  async function copyLink() {
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {!canEdit ? (
        <div role="status" className="rounded-2xl border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm font-bold text-animeo-warning">Vous n’avez pas la permission de modifier les paramètres publics. Contactez un administrateur.</div>
      ) : null}
      <fieldset disabled={!canEdit} className="space-y-6 disabled:opacity-60">
      <Card className="p-5 sm:p-6">
        <SectionTitle title="Mon profil" description="Ces informations seront utilisées sur votre espace professionnel et votre page publique." />
        <div className="mb-6 grid gap-4 md:grid-cols-2">
          <ImagePicker label="Photo du professionnel" value={draft.photo} onChange={(next) => update("photo", next)} />
          <ImagePicker label="Logo de l’entreprise" value={draft.logo} onChange={(next) => update("logo", next)} shape="square" />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Prénom"><input value={draft.firstName} onChange={(event) => update("firstName", event.target.value)} className={inputClassName} required /></Field>
          <Field label="Nom"><input value={draft.lastName} onChange={(event) => update("lastName", event.target.value)} className={inputClassName} required /></Field>
          <ProfessionField id="settings-profession" label="Profession" locked={professionLocked} value={draft.profession} onChange={(next) => update("profession", next)} inputClassName={inputClassName} labelClassName={fieldLabelClassName} />
          <Field label="Nom de l’entreprise"><input value={draft.company} onChange={(event) => update("company", event.target.value)} className={inputClassName} /></Field>
          {/* Numéro RNA pour un ostéopathe (figé une fois vérifié), agrément facultatif sinon. */}
          <div className="md:col-span-2">
            <RegistrationNumberField
              id="settings-registration-number"
              rna={requiresRna(draft.profession)}
              state={registrationNumberState(verificationStatus, value.registrationNumber)}
              value={draft.registrationNumber ?? ""}
              onChange={(next) => update("registrationNumber", next.trim() ? next : null)}
              inputClassName={inputClassName}
              labelClassName={fieldLabelClassName}
            />
          </div>
          <Field label="Téléphone"><input type="tel" value={draft.phone} onChange={(event) => update("phone", event.target.value)} className={inputClassName} /></Field>
          <Field label="Email"><input type="email" value={draft.email} onChange={(event) => update("email", event.target.value)} className={inputClassName} /></Field>
          {hasCabinet(draft.practiceMode) ? (
            <>
              <div className="md:col-span-2">
                <Field label="Adresse du cabinet">
                  <AddressAutocomplete value={draft.address} onQueryChange={(value) => update("address", value)} onSelect={applySelectedAddress} inputClassName={inputClassName} />
                </Field>
              </div>
              <Field label="Code postal"><input value={draft.postalCode} onChange={(event) => update("postalCode", event.target.value)} className={inputClassName} inputMode="numeric" /></Field>
              <Field label="Ville"><input value={draft.city} onChange={(event) => update("city", event.target.value)} className={inputClassName} /></Field>
            </>
          ) : null}
          {visitsHomes(draft.practiceMode) ? (
            <div className="md:col-span-2">
              <h3 className="mb-3 text-sm font-black text-animeo-dark">Secteur d’intervention</h3>
              <ServiceAreaFields idPrefix="profile-area" draft={area} onChange={setArea} currentText={value.serviceAreaLabel ? undefined : value.location || undefined} />
            </div>
          ) : (
            <div className="md:col-span-2"><Field label="Zone d’intervention" hint="Affichée sur votre page publique, ex. « Rouen et Normandie »."><input value={draft.location} onChange={(event) => update("location", event.target.value)} className={inputClassName} /></Field></div>
          )}
          <div className="md:col-span-2"><Field label="Bio courte"><textarea value={draft.bio} onChange={(event) => update("bio", event.target.value)} className={textareaClassName} /></Field></div>
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle
          title="Mode d’exercice"
          description="Votre façon de travailler, pas une fermeture passagère : elle décide de ce que vos clients peuvent réserver, et de ce qui vous est proposé ici."
        />
        <div className="grid gap-3 sm:grid-cols-3" role="group" aria-label="Mode d’exercice">
          {PRACTICE_MODES.map((mode) => {
            const selected = draft.practiceMode === mode.value;
            return (
              <button
                key={mode.value}
                type="button"
                aria-pressed={selected}
                onClick={() => update("practiceMode", mode.value)}
                className={`rounded-2xl border p-4 text-left transition ${selected ? "border-animeo bg-animeo-soft" : "border-animeo-border bg-white hover:border-animeo"}`}
              >
                <span className="block text-sm font-black text-animeo-dark">{mode.label}</span>
                <span className="mt-1 block text-xs font-semibold text-animeo-muted">{mode.description}</span>
              </button>
            );
          })}
        </div>

        {hasCabinet(draft.practiceMode) ? null : (
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <p className="text-sm font-bold text-animeo-muted">
                Sans cabinet, vos tournées partent d’ailleurs : votre domicile, un local, une écurie. Cette adresse sert à calculer vos trajets et
                n’apparaît jamais sur votre page de réservation.
              </p>
            </div>
            <Field label="Nom du point de départ" hint="Pour vous y retrouver, ex. « Maison » ou « Local ».">
              <input value={draft.departureLabel ?? ""} onChange={(event) => update("departureLabel", event.target.value || null)} className={inputClassName} placeholder="Maison" />
            </Field>
            <Field label="Adresse de départ" hint="Privée : elle ne sera montrée à personne.">
              <AddressAutocomplete
                value={draft.departureAddress ?? ""}
                onQueryChange={(value) => update("departureAddress", value || null)}
                onSelect={(result) => update("departureAddress", result.label)}
                inputClassName={inputClassName}
              />
            </Field>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="bg-gradient-to-r from-animeo-soft to-white p-5 sm:p-6">
          <SectionTitle title="Votre lien de réservation" description="Partagez ce lien avec vos clients pour recevoir leurs demandes de rendez-vous." />
          {/* grid-cols-1 : sans colonne déclarée, la grille prend la largeur
              minimale de son contenu — ici le domaine, insécable — et la
              ligne dépassait de l'écran sur téléphone. */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
            <Field label="Slug public" hint="Lettres minuscules, chiffres et tirets uniquement.">
              <div className="flex overflow-hidden rounded-xl border border-animeo-border bg-white focus-within:border-animeo">
                {/* Le domaine est une chaîne insécable : sans troncature, sa
                    largeur minimale imposait 421 px au formulaire entier et
                    faisait déborder la page sur les petits écrans. */}
                <span className="flex max-w-[55%] items-center truncate border-r border-animeo-border bg-animeo-bg px-3 text-sm font-bold text-animeo-muted" title={publicLinkPrefix}>{publicLinkPrefix}</span>
                <input value={draft.slug} onChange={(event) => update("slug", cleanSlug(event.target.value))} className="h-11 min-w-0 flex-1 px-3 text-sm font-bold text-animeo-dark outline-none" required />
              </div>
            </Field>
                        <Button type="button" variant="secondary" onClick={copyLink} icon={copied ? <Check aria-hidden="true" className="h-4 w-4" /> : undefined} className="self-end">{copied ? "Lien copié" : "Copier le lien"}</Button>
          </div>
          <div className="mt-5 rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs font-extrabold uppercase tracking-[0.11em] text-animeo-muted">Aperçu du lien public</p>
            {/* Le lien enregistré s'ouvre ; un nom pas encore enregistré mènerait
                à une page qui n'existe pas encore. */}
            {draft.slug && draft.slug === value.slug ? (
              <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="mt-2 block break-all text-base font-black text-animeo underline-offset-4 hover:underline">{publicUrl}</a>
            ) : (
              <p className="mt-2 break-all text-base font-black text-animeo">{publicUrl}</p>
            )}
          </div>
        </div>
      </Card>

      <div className="flex justify-end">
                <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer les modifications"}</Button>
      </div>
      </fieldset>
    </form>
  );
}
