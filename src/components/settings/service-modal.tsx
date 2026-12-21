"use client";

import { useState, type FormEvent } from "react";
import { Check, Info } from "lucide-react";
import { Field, ImagePicker, fieldDescribedBy, inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Modal, ModalMoreOptions, ModalSection } from "@/components/ui/modal";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import { useUnsavedChangesWarning } from "@/components/ui/unsaved-changes-warning";
import type { AnimalType, ServiceSettings } from "@/data/settings";
import { hasCabinet, visitsHomes, type PracticeMode } from "@/lib/practice-mode";
import { servicePhotoFor } from "@/data/service-photos";
import type { PublicAnimalType } from "@/data/public-booking";
import { APPOINTMENT_DURATION_PRESETS } from "@/data/durations";

type ServiceModalProps = {
  service?: ServiceSettings;
  /** Nouvelle prestation pré-remplie (« Dupliquer ») : créée, jamais modifiée. */
  template?: ServiceSettings;
  zoneNames: string[];
  /** Délai général des relances, en clair (« 6 mois puis 12 mois »). */
  generalDelay: string;
  practiceMode: PracticeMode;
  defaultDuration: number;
  saving: boolean;
  onClose: () => void;
  onSave: (service: ServiceSettings) => void;
};

const animals: AnimalType[] = ["Chien", "Chat", "Cheval", "NAC", "Petit ruminant"];
const standardDurations: readonly number[] = APPOINTMENT_DURATION_PRESETS;

const emptyServiceBase: Omit<ServiceSettings, "duration"> = {
  id: "",
  name: "",
  description: "",
  // Rien de choisi d'avance (audit du 2026-12-07, A16) : ni espèce, ni prix
  // inventés que le praticien laisserait passer sans les voir.
  animals: [],
  cabinetEnabled: true,
  cabinetPrice: Number.NaN,
  homeEnabled: true,
  homePrice: Number.NaN,
  travelFeesEnabled: false,
  travelFeeMode: "fixed",
  fixedTravelFee: 10,
  zoneFees: {},
  kilometricRate: 0.6,
  suggestedReminder: "Délai général",
  active: true,
  photoUrl: null,
};

/** Ce que chaque choix change vraiment pour le client. */
const FEE_EFFECT: Record<"none" | ServiceSettings["travelFeeMode"], string> = {
  none: "Le client voit le prix à domicile, sans supplément.",
  fixed: "Ajouté au tarif de la séance sur votre page de réservation.",
  zone: "Le montant du secteur du client est ajouté au prix. Hors de vos secteurs, rien n’est ajouté.",
  kilometric: "Pour votre information : ce tarif n’est ni affiché au client ni ajouté au prix. À vous de l’ajouter selon la distance.",
};

export function ServiceModal({ service, template, zoneNames, generalDelay, practiceMode, defaultDuration, saving, onClose, onSave }: ServiceModalProps) {
  // Une prestation ne peut être proposée que là où le professionnel exerce :
  // sans cabinet, pas de tarif cabinet à régler ni d'interrupteur à laisser
  // traîner. Le mode non pratiqué est forcé à « non proposé ».
  const offersCabinet = hasCabinet(practiceMode);
  const offersHome = visitsHomes(practiceMode);
  const [draft, setDraft] = useState<ServiceSettings>(service ?? template ?? { ...emptyServiceBase, duration: defaultDuration });
  const [durationMode, setDurationMode] = useState(standardDurations.includes(draft.duration) ? String(draft.duration) : "custom");
  const [initialSnapshot] = useState(() => JSON.stringify(draft));
  const isDirty = JSON.stringify(draft) !== initialSnapshot;
  const { guard } = useUnsavedChangesWarning(isDirty);
  function guardedClose() {
    guard(onClose);
  }
  const feeSelection = draft.travelFeesEnabled ? draft.travelFeeMode : "none";

  function update<K extends keyof ServiceSettings>(key: K, value: ServiceSettings[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  const [attempted, setAttempted] = useState(false);
  const missingCabinetPrice = offersCabinet && draft.cabinetEnabled && Number.isNaN(draft.cabinetPrice);
  const missingHomePrice = offersHome && draft.homeEnabled && Number.isNaN(draft.homePrice);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAttempted(true);
    if ((!draft.cabinetEnabled && !draft.homeEnabled) || draft.animals.length === 0 || missingCabinetPrice || missingHomePrice) return;
    onSave(draft);
  }

  function updateFeeMode(value: "none" | ServiceSettings["travelFeeMode"]) {
    if (value === "none") {
      update("travelFeesEnabled", false);
      return;
    }
    setDraft((current) => ({ ...current, travelFeesEnabled: true, travelFeeMode: value }));
  }

  function toggleAnimal(animal: AnimalType) {
    update("animals", draft.animals.includes(animal) ? draft.animals.filter((item) => item !== animal) : [...draft.animals, animal]);
  }

  const prices: string[] = [];
  if (offersCabinet && draft.cabinetEnabled && !Number.isNaN(draft.cabinetPrice)) prices.push(`Cabinet ${formatEuro(draft.cabinetPrice)}`);
  if (offersHome && draft.homeEnabled && !Number.isNaN(draft.homePrice)) {
    prices.push(
      feeSelection === "fixed" ? `Domicile ${formatEuro(draft.homePrice + draft.fixedTravelFee)}, déplacement compris`
        : feeSelection === "zone" ? `Domicile ${formatEuro(draft.homePrice)} + selon le secteur`
          : feeSelection === "kilometric" ? `Domicile ${formatEuro(draft.homePrice)} + ${formatNumber(draft.kilometricRate, 2)} €/km`
            : `Domicile ${formatEuro(draft.homePrice)}`,
    );
  }

  return (
    <Modal
      title={service ? "Modifier la prestation" : "Nouvelle prestation"}
      description="Nom, animaux, lieux et tarifs de la prestation."
      onClose={guardedClose}
      onSubmit={submit}
      size="md"
      summary={
        <p className="truncate text-sm text-animeo-muted">
          <span className="font-semibold text-animeo-dark">{draft.name.trim() || "Sans nom"}</span>
          {" · "}{formatDurationLabel(draft.duration)}
          {prices.length > 0 ? <> · {prices.join(" · ")}</> : null}
        </p>
      }
      footer={
        <>
          <Button type="button" variant="secondary" data-cancel onClick={guardedClose}>Annuler</Button>
          <Button type="submit" disabled={saving} icon={<Check aria-hidden="true" className="h-4 w-4" />}>{saving ? "Enregistrement…" : service ? "Enregistrer" : "Créer la prestation"}</Button>
        </>
      }
    >
      <ModalSection title="Prestation">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
          <Field label="Nom de la prestation"><input value={draft.name} onChange={(event) => update("name", event.target.value)} className={inputClassName} required /></Field>
          <Field label="Durée">
            <select value={durationMode} onChange={(event) => { setDurationMode(event.target.value); if (event.target.value !== "custom") update("duration", Number(event.target.value)); }} className={inputClassName}>
              {standardDurations.map((duration) => <option key={duration} value={duration}>{formatDurationLabel(duration)}</option>)}
              <option value="custom">Autre durée</option>
            </select>
          </Field>
          {durationMode === "custom" ? (
            <div className="sm:col-start-2"><Field label="Durée en minutes"><input type="number" inputMode="numeric" min="5" max="480" step="1" required value={draft.duration || ""} onChange={(event) => update("duration", Number(event.target.value))} className={inputClassName} /></Field></div>
          ) : null}
          <div className="sm:col-span-2"><Field label="Description courte"><textarea value={draft.description} onChange={(event) => update("description", event.target.value)} className={textareaClassName} rows={2} /></Field></div>
        </div>
      </ModalSection>

      <ModalSection title="Animaux concernés">
        <div role="group" aria-label="Animaux concernés" className="flex flex-wrap gap-2">
          {animals.map((animal) => {
            const selected = draft.animals.includes(animal);
            return (
              <button
                key={animal}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleAnimal(animal)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 text-sm font-medium text-animeo-dark transition ${
                  selected ? "border-animeo bg-animeo-soft" : "border-animeo-border bg-animeo-surface hover:border-animeo-border-strong"
                }`}
              >
                <SpeciesAvatar species={animal} size={32} />
                {animal}
              </button>
            );
          })}
        </div>
        {attempted && draft.animals.length === 0 ? <p role="alert" className="mt-3 text-sm font-medium text-animeo-danger">Choisissez au moins une espèce.</p> : null}
      </ModalSection>

      <ModalSection title="Lieux et tarifs">
        <div className="divide-y divide-animeo-border-soft">
          {offersCabinet ? (
            <PlaceRow id="service-cabinet" label="Au cabinet" priceLabel="Prix au cabinet" enabled={draft.cabinetEnabled} price={draft.cabinetPrice} missing={attempted && missingCabinetPrice} onToggle={(value) => update("cabinetEnabled", value)} onPrice={(value) => update("cabinetPrice", value)} />
          ) : null}
          {offersHome ? (
            <div className="py-2 first:pt-0 last:pb-0">
              <PlaceRow id="service-home" label="À domicile" priceLabel="Prix à domicile" enabled={draft.homeEnabled} price={draft.homePrice} missing={attempted && missingHomePrice} onToggle={(value) => update("homeEnabled", value)} onPrice={(value) => update("homePrice", value)} />
              {draft.homeEnabled ? (
                <div className="mb-2 mt-3 grid gap-4 sm:grid-cols-2">
                  <Field label="Frais de déplacement">
                    <select value={feeSelection} onChange={(event) => updateFeeMode(event.target.value as "none" | ServiceSettings["travelFeeMode"])} className={inputClassName}>
                      <option value="none">Aucun frais</option>
                      <option value="fixed">Montant fixe</option>
                      <option value="zone">Selon le secteur</option>
                      <option value="kilometric">Au kilomètre</option>
                    </select>
                  </Field>
                  {feeSelection === "fixed" ? (
                    <Field label="Montant fixe"><PriceInput value={draft.fixedTravelFee} onChange={(value) => update("fixedTravelFee", value)} /></Field>
                  ) : null}
                  {feeSelection === "kilometric" ? (
                    <Field label="Tarif par kilomètre"><PriceInput value={draft.kilometricRate} onChange={(value) => update("kilometricRate", value)} step="0.01" unit="€/km" /></Field>
                  ) : null}
                  {feeSelection === "zone" ? (
                    zoneNames.length > 0 ? (
                      <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
                        {zoneNames.map((zone) => <Field key={zone} label={zone}><PriceInput value={draft.zoneFees[zone] ?? 0} onChange={(value) => update("zoneFees", { ...draft.zoneFees, [zone]: value })} prefix="+" /></Field>)}
                      </div>
                    ) : (
                      <p className="text-sm font-medium text-animeo-danger sm:col-span-2">Vous n’avez pas encore de secteur. Créez-en un dans Secteurs pour utiliser ce mode ; sinon, aucun frais n’est ajouté.</p>
                    )
                  ) : null}
                  <p className="flex items-start gap-2 text-sm text-animeo-muted sm:col-span-2" data-testid="travel-fee-effect">
                    <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-animeo" />
                    <span>{FEE_EFFECT[feeSelection]}</span>
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        {!draft.cabinetEnabled && !draft.homeEnabled ? <p role="alert" className="mt-3 text-sm font-medium text-animeo-danger">Proposez la prestation au cabinet, à domicile, ou les deux.</p> : null}
      </ModalSection>

      <ModalMoreOptions id="service-options" hint="Photo, relance après la séance">
        <ImagePicker
          label="Photo de la prestation"
          value={servicePhotoFor(draft.photoUrl, (draft.animals[0] ?? "Chien") as PublicAnimalType)}
          onChange={(value) => update("photoUrl", value)}
          shape="square"
        />
        <Field id="service-follow-up" label="Relance après la séance" hint="Un délai choisi ici remplace celui de la première relance. Le délai général se règle dans Paramètres › Rappels.">
          <select aria-describedby={fieldDescribedBy("service-follow-up", { hasHint: true })} value={draft.suggestedReminder} onChange={(event) => update("suggestedReminder", event.target.value as ServiceSettings["suggestedReminder"])} className={inputClassName}>
            <option value="Délai général">Délai général ({generalDelay})</option>
            <option value="3 mois">3 mois</option>
            <option value="6 mois">6 mois</option>
            <option value="12 mois">12 mois</option>
            <option value="Aucun">Aucune relance</option>
          </select>
        </Field>
      </ModalMoreOptions>
    </Modal>
  );
}

/** Un lieu : l'interrupteur et son nom à gauche, le prix à droite, sur une ligne. */
function PlaceRow({ id, label, priceLabel, enabled, price, missing = false, onToggle, onPrice }: { id: string; label: string; priceLabel: string; enabled: boolean; price: number; missing?: boolean; onToggle: (value: boolean) => void; onPrice: (value: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2 first:pt-0">
      <Switch checked={enabled} onChange={onToggle} labelledBy={`${id}-label`} />
      <span id={`${id}-label`} className="min-w-0 flex-1 whitespace-nowrap font-medium text-animeo-dark">{label}</span>
      {enabled ? (
        <label className="flex items-center gap-3">
          {/* Sur téléphone, le nom du lieu suffit à côté du prix. */}
          <span className="text-sm text-animeo-muted max-sm:sr-only">{priceLabel}</span>
          <span className="w-28"><PriceInput value={price} onChange={onPrice} label={priceLabel} invalid={missing} /></span>
        </label>
      ) : <span className="text-sm text-animeo-muted">Non proposé</span>}
      {enabled && missing ? <p role="alert" className="w-full text-sm font-medium text-animeo-danger">Indiquez le prix.</p> : null}
    </div>
  );
}

function formatDurationLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`;
}

function PriceInput({ value, onChange, prefix, step = "1", unit = "€", label, invalid = false }: { value: number; onChange: (value: number) => void; prefix?: string; step?: string; unit?: string; label?: string; invalid?: boolean }) {
  // Prix vide (NaN) : champ vide, à remplir, plutôt qu'un « 0 » ou un prix inventé.
  return <div className="relative"><input type="number" min="0" step={step} value={Number.isNaN(value) ? "" : value} onChange={(event) => onChange(event.target.value === "" ? Number.NaN : Number(event.target.value))} aria-label={label} aria-invalid={invalid || undefined} className={`${inputClassName} ${invalid ? "border-animeo-danger" : ""} ${prefix ? "pl-8" : ""} ${unit.length > 1 ? "pr-16" : "pr-9"}`} />{prefix ? <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-animeo-muted">{prefix}</span> : null}<span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium text-animeo-muted">{unit}</span></div>;
}

function formatNumber(value: number, maximumFractionDigits = 2) {
  return new Intl.NumberFormat("fr-FR", { minimumFractionDigits: value % 1 === 0 ? 0 : maximumFractionDigits, maximumFractionDigits }).format(value);
}

function formatEuro(value: number) {
  return `${formatNumber(value, 2)} €`;
}
