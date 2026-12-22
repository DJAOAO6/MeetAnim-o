"use client";

import { ProfessionField, RegistrationNumberField } from "@/components/settings/profession-fields";
import { registrationNumberState, requiresRna, type VerificationStatus } from "@/lib/registration-number";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Building2, Car, CarFront, DoorOpen, House, KeyRound, MapPinned, Pencil, Phone, Accessibility, UserRound, type LucideIcon } from "lucide-react";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { InfoList, InfoRow, SettingsBlock } from "@/components/settings/settings-blocks";
import { Field, inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import { streetLineOf, type GeocodedAddress } from "@/data/geocoding";
import type { ProfileSettings } from "@/data/settings";
import { hasCabinet, PRACTICE_MODES, visitsHomes } from "@/lib/practice-mode";
import { ServiceAreaFields, serviceAreaFields, serviceAreaUnconfirmed, type ServiceAreaDraft } from "@/components/settings/service-area-fields";

type ProfileSettingsTabProps = {
  value: ProfileSettings;
  /** Vérification du numéro RNA de l'espace : fige le numéro une fois vérifié. */
  verificationStatus: VerificationStatus;
  /** Espace configuré : le métier ne se modifie plus. */
  professionLocked: boolean;
  saving?: boolean;
  canEdit?: boolean;
  onSave: (value: ProfileSettings) => void;
  /** Prévient la page : changer de section demande alors confirmation. */
  onDirtyChange?: (dirty: boolean) => void;
};

/** Les champs que ce formulaire modifie, comptés dans « N modifications ». */
const TRACKED_FIELDS = [
  "firstName", "lastName", "profession", "company", "registrationNumber",
  "phone", "email", "address", "postalCode", "city", "location",
  "cabinetName", "cabinetInstructions", "parkingInformation", "accessibilityInformation",
  "practiceMode", "departureLabel", "departureAddress",
] as const satisfies readonly (keyof ProfileSettings)[];

function initialArea(value: ProfileSettings): ServiceAreaDraft {
  return { label: value.serviceAreaLabel ?? "", latitude: value.serviceAreaLatitude, longitude: value.serviceAreaLongitude, radiusKm: value.serviceAreaLabel ? value.serviceAreaRadiusKm : 30 };
}

function sameArea(a: ServiceAreaDraft, b: ServiceAreaDraft) {
  return a.label.trim() === b.label.trim() && a.latitude === b.latitude && a.longitude === b.longitude && a.radiusKm === b.radiusKm;
}

const SECTIONS = [
  { id: "cabinet-vous", label: "Vous" },
  { id: "cabinet-contact", label: "Contact et cabinet" },
  { id: "cabinet-secteur", label: "Secteur et mode d’exercice" },
] as const;

/** Une section de la page : carte titrée, repérée par le sommaire. */
function CabinetSection({ id, icon, title, description, children }: { id: string; icon: LucideIcon; title: string; description: string; children: ReactNode }) {
  return <SettingsBlock id={id} icon={icon} title={title} description={description}>{children}</SettingsBlock>;
}

/** Venir au cabinet : rarement modifié, donc résumé d'abord. */
const ACCESS_FIELDS = [
  { key: "cabinetName", label: "Nom du cabinet", icon: Building2 },
  { key: "cabinetInstructions", label: "Instructions d’accès", icon: KeyRound },
  { key: "parkingInformation", label: "Stationnement", icon: CarFront },
  { key: "accessibilityInformation", label: "Accessibilité", icon: Accessibility },
] as const;

const MODE_ICONS: Record<ProfileSettings["practiceMode"], readonly LucideIcon[]> = {
  OFFICE_ONLY: [Building2],
  HOME_ONLY: [Car],
  BOTH: [Building2, Car],
};

const fieldLabelClassName = "mb-2 block text-sm font-bold text-animeo-dark";

export function ProfileSettingsTab({ value, verificationStatus, professionLocked, saving = false, canEdit = true, onSave, onDirtyChange }: ProfileSettingsTabProps) {
  const [draft, setDraft] = useState(value);
  // Secteur d'intervention : choisi par commune et rayon ; le texte public en est tiré.
  const [area, setArea] = useState<ServiceAreaDraft>(() => initialArea(value));
  // Déplié à la demande ; les données restent même quand le groupe est masqué.
  const [accessOpen, setAccessOpen] = useState(false);
  const [currentSection, setCurrentSection] = useState<string>(SECTIONS[0].id);

  // Une modification = un champ différent de ce qui est enregistré. Le
  // secteur compte pour une seule, et seulement quand il est proposé.
  const changes = TRACKED_FIELDS.filter((key) => (draft[key] ?? "") !== (value[key] ?? "")).length
    + (visitsHomes(draft.practiceMode) && !sameArea(area, initialArea(value)) ? 1 : 0);
  const dirty = changes > 0;

  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  // Sommaire : la section la plus haute visible est mise en avant.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visible = new Map<string, boolean>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting);
      const first = SECTIONS.find((section) => visible.get(section.id));
      if (first) setCurrentSection(first.id);
    }, { rootMargin: "-80px 0px -55% 0px" });
    for (const section of SECTIONS) {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);

  function update<K extends keyof ProfileSettings>(key: K, next: ProfileSettings[K]) {
    setDraft((current) => ({ ...current, [key]: next }));
  }

  function applySelectedAddress(result: GeocodedAddress) {
    setDraft((current) => ({ ...current, address: streetLineOf(result), postalCode: result.postcode, city: result.city }));
  }

  function cancel() {
    setDraft(value);
    setArea(initialArea(value));
    setAccessOpen(false);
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

  function goTo(id: string) {
    const element = document.getElementById(id);
    if (!element) return;
    element.scrollIntoView({ behavior: "smooth", block: "start" });
    setCurrentSection(id);
  }

  return (
    <form onSubmit={submit} className="xl:grid xl:grid-cols-[minmax(0,48rem)_11rem] xl:gap-8">
      <div className="min-w-0 space-y-4">
      {!canEdit ? (
        <div role="status" className="rounded-2xl border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm font-bold text-animeo-warning">Vous n’avez pas la permission de modifier les paramètres publics. Contactez un administrateur.</div>
      ) : null}
      <fieldset disabled={!canEdit} className="min-w-0 space-y-4 disabled:opacity-60">
      <CabinetSection id="cabinet-vous" icon={UserRound} title="Vous" description="Qui vous êtes : votre nom, votre métier, votre entreprise. Votre photo et votre présentation se règlent dans « Présentation et lien ».">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Prénom"><input value={draft.firstName} onChange={(event) => update("firstName", event.target.value)} className={inputClassName} autoComplete="given-name" required /></Field>
          <Field label="Nom"><input value={draft.lastName} onChange={(event) => update("lastName", event.target.value)} className={inputClassName} autoComplete="family-name" required /></Field>
          <ProfessionField id="settings-profession" label="Profession" locked={professionLocked} value={draft.profession} onChange={(next) => update("profession", next)} inputClassName={inputClassName} labelClassName={fieldLabelClassName} />
          {/* Numéro RNA pour un ostéopathe (figé une fois vérifié), agrément facultatif sinon. */}
          <RegistrationNumberField
            id="settings-registration-number"
            rna={requiresRna(draft.profession)}
            state={registrationNumberState(verificationStatus, value.registrationNumber)}
            value={draft.registrationNumber ?? ""}
            onChange={(next) => update("registrationNumber", next.trim() ? next : null)}
            inputClassName={inputClassName}
            labelClassName={fieldLabelClassName}
          />
          <div className="md:col-span-2"><Field label="Nom de l’entreprise" hint="Facultatif : affiché à côté de votre nom, en haut de votre page."><input value={draft.company} onChange={(event) => update("company", event.target.value)} className={`${inputClassName} md:max-w-md`} autoComplete="organization" /></Field></div>
        </div>
      </CabinetSection>

      <CabinetSection id="cabinet-contact" icon={Phone} title={hasCabinet(draft.practiceMode) ? "Contact et cabinet" : "Contact"} description={hasCabinet(draft.practiceMode) ? "Comment vos clients vous joignent et où vous trouver." : "Comment vos clients vous joignent."}>
        <div className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]">
          <Field label="Téléphone"><input type="tel" value={draft.phone} onChange={(event) => update("phone", event.target.value)} className={inputClassName} autoComplete="tel" /></Field>
          <Field label="E-mail" hint="Affiché sur votre page de réservation."><input type="email" value={draft.email} onChange={(event) => update("email", event.target.value)} className={inputClassName} autoComplete="email" /></Field>
        </div>
        {hasCabinet(draft.practiceMode) ? (
          <div className="mt-4 grid gap-4 md:grid-cols-[7rem_minmax(0,1fr)]">
            <div className="md:col-span-2">
              <Field label="Adresse du cabinet">
                <AddressAutocomplete value={draft.address} onQueryChange={(value) => update("address", value)} onSelect={applySelectedAddress} inputClassName={inputClassName} />
              </Field>
            </div>
            <Field label="Code postal"><input value={draft.postalCode} onChange={(event) => update("postalCode", event.target.value)} className={inputClassName} inputMode="numeric" autoComplete="postal-code" /></Field>
            <Field label="Ville"><input value={draft.city} onChange={(event) => update("city", event.target.value)} className={inputClassName} autoComplete="address-level2" /></Field>
          </div>
        ) : null}
        {hasCabinet(draft.practiceMode) && !accessOpen ? (
          <div className="mt-6 border-t border-animeo-border-soft pt-5" data-testid="access-summary">
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-animeo-dark"><DoorOpen aria-hidden="true" className="h-4 w-4 text-animeo" />Venir au cabinet</h3>
              <Button type="button" variant="secondary" icon={<Pencil aria-hidden="true" className="h-4 w-4" />} onClick={() => setAccessOpen(true)}>Modifier les informations d’accès</Button>
            </div>
            <InfoList>
              {ACCESS_FIELDS.map((field) => <InfoRow key={field.key} icon={field.icon} label={field.label} value={draft[field.key]?.trim()} />)}
            </InfoList>
          </div>
        ) : null}
        {hasCabinet(draft.practiceMode) && accessOpen ? (
          <div className="mt-6 grid gap-4 border-t border-animeo-border-soft pt-5" data-testid="access-form">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-animeo-dark"><DoorOpen aria-hidden="true" className="h-4 w-4 text-animeo" />Venir au cabinet</h3>
            <Field label="Nom du cabinet" hint="Facultatif : affiché au-dessus de l’adresse, ex. « Centre Rivada »."><input autoFocus value={draft.cabinetName ?? ""} onChange={(event) => update("cabinetName", event.target.value || null)} className={`${inputClassName} md:max-w-md`} /></Field>
            <Field label="Instructions d’accès"><textarea value={draft.cabinetInstructions ?? ""} onChange={(event) => update("cabinetInstructions", event.target.value || null)} className={textareaClassName} placeholder="Ex. 2e étage, interphone au nom de…" /></Field>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Stationnement"><textarea value={draft.parkingInformation ?? ""} onChange={(event) => update("parkingInformation", event.target.value || null)} className={textareaClassName} placeholder="Ex. Parking gratuit devant le cabinet" /></Field>
              <Field label="Accessibilité"><textarea value={draft.accessibilityInformation ?? ""} onChange={(event) => update("accessibilityInformation", event.target.value || null)} className={textareaClassName} placeholder="Ex. Accès de plain-pied, PMR" /></Field>
            </div>
          </div>
        ) : null}
      </CabinetSection>

      <CabinetSection id="cabinet-secteur" icon={MapPinned} title="Secteur et mode d’exercice" description="Votre façon de travailler, pas une fermeture passagère : elle décide de ce que vos clients peuvent réserver.">
        <div className="grid gap-3 sm:grid-cols-3" role="group" aria-label="Mode d’exercice">
          {PRACTICE_MODES.map((mode) => {
            const selected = draft.practiceMode === mode.value;
            return (
              <button
                key={mode.value}
                type="button"
                aria-pressed={selected}
                onClick={() => update("practiceMode", mode.value)}
                className={`rounded-xl border p-4 text-left transition ${selected ? "border-animeo bg-animeo-soft" : "border-animeo-border bg-animeo-surface hover:border-animeo"}`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-animeo-dark">
                  <span aria-hidden="true" className="flex gap-1 text-animeo">{MODE_ICONS[mode.value].map((ModeIcon, index) => <ModeIcon key={index} className="h-5 w-5" strokeWidth={1.8} />)}</span>
                  {mode.label}
                </span>
                <span className="mt-1 block text-xs text-animeo-muted">{mode.description}</span>
              </button>
            );
          })}
        </div>

        {visitsHomes(draft.practiceMode) ? (
          <div className="mt-5">
            <h3 className="mb-3 text-sm font-semibold text-animeo-dark">Secteur d’intervention</h3>
            <ServiceAreaFields idPrefix="profile-area" draft={area} onChange={setArea} currentText={value.serviceAreaLabel ? undefined : value.location || undefined} />
          </div>
        ) : (
          <div className="mt-5"><Field label="Zone d’intervention" hint="Pour vous seulement. Votre page de réservation montre la ville du cabinet."><input value={draft.location} onChange={(event) => update("location", event.target.value)} className={`${inputClassName} md:max-w-md`} /></Field></div>
        )}

        {hasCabinet(draft.practiceMode) ? null : (
          <div className="mt-5 grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-animeo-dark md:col-span-2"><House aria-hidden="true" className="h-4 w-4 text-animeo" />Point de départ privé</h3>
            <p className="text-sm text-animeo-muted md:col-span-2">
              Sans cabinet, vos déplacements partent d’ailleurs : votre domicile, un local, une écurie. Cette adresse sert à calculer vos trajets et
              n’apparaît jamais sur votre page de réservation.
            </p>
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
      </CabinetSection>

      {/* Toujours à portée, collée au bas de l'écran (au-dessus de la barre
          du téléphone) : elle dit ce qui reste à enregistrer (A22). */}
      <div className="sticky bottom-[calc(var(--bottom-nav-top)+0.75rem)] z-10 flex flex-wrap items-center justify-end gap-x-3 gap-y-2 rounded-lg border border-animeo-border bg-animeo-surface/95 p-3 backdrop-blur md:bottom-4">
        <p role="status" data-testid="profile-dirty-status" className="flex w-full items-center gap-2 text-sm font-medium text-animeo-dark empty:hidden sm:mr-auto sm:w-auto">
          {dirty ? (
            <>
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-animeo-warning" />
              {changes === 1 ? "1 modification non enregistrée" : `${changes} modifications non enregistrées`}
            </>
          ) : null}
        </p>
        <div className="ml-auto flex gap-2 max-md:w-full max-md:[&>button]:flex-1">
          {dirty ? <Button type="button" variant="secondary" onClick={cancel} disabled={saving}>Annuler</Button> : null}
          {/* « Enregistrer » sur téléphone ; le nom complet reste lu. */}
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : <span>Enregistrer<span className="max-sm:sr-only"> les modifications</span></span>}</Button>
        </div>
      </div>
      </fieldset>
      </div>

      <nav aria-label="Sur cette page" className="hidden xl:block">
        <div className="sticky top-24">
          <p className="mb-2 text-xs font-medium text-animeo-muted">Sur cette page</p>
          <ul className="space-y-0.5 border-l border-animeo-border">
            {SECTIONS.map((section) => {
              const active = currentSection === section.id;
              const label = section.id === "cabinet-contact" && !hasCabinet(draft.practiceMode) ? "Contact" : section.label;
              return (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    onClick={(event) => { event.preventDefault(); goTo(section.id); }}
                    aria-current={active ? "true" : undefined}
                    className={`-ml-px block border-l-2 py-1.5 pl-3 text-sm transition ${active ? "border-animeo font-semibold text-animeo-dark" : "border-transparent text-animeo-muted hover:text-animeo-dark"}`}
                  >
                    {label}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </form>
  );
}
