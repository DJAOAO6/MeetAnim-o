"use client";

import { useState } from "react";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { UnifiedSearch, type UnifiedSearchSelection } from "@/components/search/unified-search";
import { formatEuros } from "@/lib/format";
import type { AvailableAppointmentView } from "@/lib/tour-runs";
import type { GeocodedAddress } from "@/data/geocoding";
import { Modal, ModalTabsBar } from "@/components/ui/modal";
import { Field, inputClassName } from "@/components/settings/settings-fields";
import { Plus } from "lucide-react";
import { SpeciesAvatar } from "@/components/ui/species-avatar";

const STOP_TABS = [
  { id: "appointments", label: "Rendez-vous du jour" },
  { id: "client", label: "Rechercher un client" },
  { id: "manual", label: "Adresse manuelle" },
] as const;


const manualStopTypes: { value: string; label: string }[] = [
  { value: "OTHER", label: "Adresse" },
  { value: "BREAK", label: "Pause" },
  { value: "MEAL", label: "Repas" },
  { value: "CLINIC", label: "Clinique" },
  { value: "STABLE", label: "Écurie" },
  { value: "SUPPLIER", label: "Fournisseur" },
];

type TourRunAddStopModalProps = {
  availableAppointments: AvailableAppointmentView[];
  onAddAppointments: (appointmentIds: string[]) => Promise<void>;
  onAddManual: (input: { type: string; label: string; address: string | null; latitude: number | null; longitude: number | null }) => Promise<void>;
  // Phase 3 quater (recherche unifiée) : un animal choisi ici ouvre le
  // formulaire de création de rendez-vous déjà existant (voir
  // TourRunAddClientAppointmentModal, phase 3 bis) — jamais un chemin
  // parallèle, cet écran ne fait que transmettre l'identifiant choisi.
  onSelectClient: (animalId: string) => void;
  onClose: () => void;
};

export function TourRunAddStopModal({ availableAppointments, onAddAppointments, onAddManual, onSelectClient, onClose }: TourRunAddStopModalProps) {
  const [tab, setTab] = useState<"appointments" | "client" | "manual">(availableAppointments.length > 0 ? "appointments" : "client");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  const [manualType, setManualType] = useState("OTHER");
  const [manualLabel, setManualLabel] = useState("");
  const [manualQuery, setManualQuery] = useState("");
  const [manualAddress, setManualAddress] = useState<GeocodedAddress | null>(null);

  function toggleSelected(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submitAppointments() {
    if (selected.size === 0) return;
    setSubmitting(true);
    await onAddAppointments([...selected]);
    setSubmitting(false);
  }

  async function submitManual() {
    if (!manualLabel.trim()) return;
    setSubmitting(true);
    await onAddManual({
      type: manualType,
      label: manualLabel.trim(),
      address: manualAddress?.label ?? (manualQuery.trim() || null),
      latitude: manualAddress?.latitude ?? null,
      longitude: manualAddress?.longitude ?? null,
    });
    setSubmitting(false);
  }

  const inputClass = inputClassName;

  return (
    <Modal
      title="Ajouter un arrêt"
      description="Un rendez-vous déjà prévu ce jour, un animal à voir, ou une adresse."
      onClose={onClose}
      size="md"
      summary={tab === "appointments" && selected.size > 0 ? <p className="text-sm text-animeo-muted">{selected.size} rendez-vous choisi{selected.size > 1 ? "s" : ""}</p> : null}
      footer={tab === "client" ? undefined : (
        <>
          <Button type="button" variant="secondary" data-cancel onClick={onClose}>Annuler</Button>
          {tab === "appointments" ? (
            <Button type="button" onClick={submitAppointments} disabled={selected.size === 0 || submitting} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>
              {submitting ? "Ajout…" : selected.size > 1 ? `Ajouter les ${selected.size} rendez-vous` : "Ajouter le rendez-vous"}
            </Button>
          ) : (
            <Button type="button" onClick={submitManual} disabled={!manualLabel.trim() || submitting} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>
              {submitting ? "Ajout…" : "Ajouter comme étape"}
            </Button>
          )}
        </>
      )}
    >
      <ModalTabsBar>
        <Tabs label="Type d’arrêt" variant="underline" tabs={STOP_TABS} value={tab} onChange={setTab} />
      </ModalTabsBar>

      <div className="pt-4">
        {tab === "client" ? (
          <div>
            <p className="mb-3 text-sm text-animeo-muted">Un rendez-vous à domicile sera créé pour l’animal choisi, à l’heure de votre choix.</p>
            <UnifiedSearch
              sources={["animal"]}
              placeholder="Rechercher un animal ou son propriétaire"
              onSelect={(selection: UnifiedSearchSelection) => { if (selection.kind === "animal") onSelectClient(selection.animal.id); }}
              onSubmitFreeText={() => {}}
            />
          </div>
        ) : null}
        {tab === "appointments" ? (
          availableAppointments.length === 0 ? (
            <p className="text-sm text-animeo-muted">Tous les rendez-vous de ce jour sont déjà dans la tournée.</p>
          ) : (
            <ul aria-label="Rendez-vous du jour" className="divide-y divide-animeo-border-soft">
              {availableAppointments.map((appointment) => (
                <li key={appointment.id}>
                  <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                    <input type="checkbox" checked={selected.has(appointment.id)} onChange={() => toggleSelected(appointment.id)} className="h-5 w-5 shrink-0 accent-animeo" />
                    {appointment.animalSpecies ? <SpeciesAvatar species={appointment.animalSpecies} size={32} /> : null}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-animeo-dark"><span className="tabular-nums">{appointment.start}</span> · {appointment.animalName}</span>
                      <span className="block truncate text-sm text-animeo-muted">{appointment.clientName}{appointment.city ? ` · ${appointment.city}` : ""} · {formatEuros(appointment.price)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )
        ) : null}
        {tab === "manual" ? (
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
              <Field label="Type">
                <select id="manual-stop-type" value={manualType} onChange={(event) => setManualType(event.target.value)} className={inputClass}>
                  {manualStopTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </Field>
              <Field label="Nom de l’arrêt">
                <input id="manual-stop-label" type="text" value={manualLabel} onChange={(event) => setManualLabel(event.target.value)} placeholder="Ex. Clinique vétérinaire de Barentin" className={inputClass} />
              </Field>
            </div>
            {manualType !== "BREAK" && manualType !== "MEAL" ? (
              <Field label="Adresse">
                <AddressAutocomplete
                  value={manualQuery}
                  onQueryChange={(value) => { setManualQuery(value); setManualAddress(null); }}
                  onSelect={setManualAddress}
                  placeholder="Rechercher une adresse ou un lieu"
                  inputClassName={inputClass}
                />
              </Field>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
