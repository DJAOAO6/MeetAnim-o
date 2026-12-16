"use client";

import { useMemo, useState, type FormEvent } from "react";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { useUnsavedChangesWarning } from "@/components/ui/unsaved-changes-warning";
import { Modal, ModalMoreOptions, ModalSection } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { ZoneModal, type ZoneFormValue } from "@/components/tours/zone-modal";
import { notify } from "@/lib/notify";
import { saveZoneAction } from "@/lib/tours-actions";
import type { GeocodedAddress } from "@/data/geocoding";
import type { Tour, Zone } from "@/data/tours";
import { Check, Plus, Trash2 } from "lucide-react";
import { DateInput, TimeInput } from "@/components/ui/date-time-input";

export type TourFormValue = {
  id?: string;
  name: string;
  recurrence: Tour["recurrence"];
  day: string;
  dateId: string | null;
  startTime: string;
  endTime: string;
  zoneIds: string[];
  status: Tour["status"];
  startType: Tour["startType"];
  startAddress: string | null;
  startLatitude: number | null;
  startLongitude: number | null;
  maxStops: number | null;
  note: string;
};

type TourModalProps = {
  /** Nom du point de départ habituel : le cabinet, ou le point privé. */
  departureLabel: string;
  tour?: Tour;
  zones: Zone[];
  onClose: () => void;
  onSave: (value: TourFormValue) => void;
  onZoneCreated: (zone: Zone) => void;
  onDelete?: (tour: Tour) => void;
};

const frenchDays = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const days = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const inputClassName = "h-11 w-full rounded-xl border border-animeo-border-strong bg-animeo-surface px-3.5 text-sm text-animeo-dark outline-none transition focus:border-animeo";

function weekdayFromDateId(dateId: string): string {
  const [year, month, day] = dateId.split("-").map(Number);
  return frenchDays[new Date(year, month - 1, day).getDay()];
}

function todayDateId(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function TourModal({ tour, zones, departureLabel, onClose, onSave, onZoneCreated, onDelete }: TourModalProps) {
  const [name, setName] = useState(tour?.name ?? "");
  const [isRecurring, setIsRecurring] = useState(tour ? tour.recurrence !== "Une seule fois" : true);
  const [recurrence, setRecurrence] = useState<Tour["recurrence"]>(tour && tour.recurrence !== "Une seule fois" ? tour.recurrence : "Toutes les semaines");
  const [day, setDay] = useState(tour?.day ?? "Lundi");
  const [date, setDate] = useState(tour?.dateId ?? todayDateId());
  const [startTime, setStartTime] = useState(tour?.startTime ?? "09:00");
  const [endTime, setEndTime] = useState(tour?.endTime ?? "18:00");
  const [zoneIds, setZoneIds] = useState<string[]>(tour?.zoneIds ?? []);
  const [zoneQuery, setZoneQuery] = useState("");
  const [creatingZone, setCreatingZone] = useState(false);
  const [zoneDraftName, setZoneDraftName] = useState<string | null>(null);
  const [status, setStatus] = useState<Tour["status"]>(tour?.status ?? "Active");
  const [startType, setStartType] = useState<Tour["startType"]>(tour?.startType ?? "Cabinet");
  const [startAddressQuery, setStartAddressQuery] = useState(tour?.startAddress ?? "");
  const [startAddress, setStartAddress] = useState<GeocodedAddress | null>(
    tour?.startAddress && tour.startCoordinates
      ? { id: "existing", label: tour.startAddress, postcode: "", city: "", latitude: tour.startCoordinates.lat, longitude: tour.startCoordinates.lng }
      : null,
  );
  const [maxStops, setMaxStops] = useState(tour?.maxStops != null ? String(tour.maxStops) : "");
  const [note, setNote] = useState(tour?.note ?? "");
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const needsAnchorDate = !isRecurring || recurrence === "Toutes les deux semaines" || recurrence === "Tous les mois";

  const [initialSnapshot] = useState(() => JSON.stringify({ name, isRecurring, recurrence, day, date, startTime, endTime, zoneIds, status, startType, startAddressQuery, maxStops, note }));
  const isDirty = JSON.stringify({ name, isRecurring, recurrence, day, date, startTime, endTime, zoneIds, status, startType, startAddressQuery, maxStops, note }) !== initialSnapshot;
  const { guard } = useUnsavedChangesWarning(isDirty);
  function guardedClose() {
    guard(onClose);
  }

  const filteredZones = useMemo(() => {
    const trimmed = zoneQuery.trim().toLocaleLowerCase("fr-FR");
    if (!trimmed) return zones;
    return zones.filter((zone) => zone.name.toLocaleLowerCase("fr-FR").includes(trimmed));
  }, [zones, zoneQuery]);
  const exactZoneMatch = zones.some((zone) => zone.name.toLocaleLowerCase("fr-FR") === zoneQuery.trim().toLocaleLowerCase("fr-FR"));

  function toggleZone(id: string) {
    setZoneIds((current) => current.includes(id) ? current.filter((zoneId) => zoneId !== id) : [...current, id]);
  }

  /**
   * Créer la zone depuis ce formulaire ouvrait jusqu'ici une zone vide : ni
   * commune, ni secteur. Une telle zone ne correspond à aucune adresse — la
   * tournée s'affichait « Secteur Rouen » mais aucun rendez-vous ne s'y
   * rattachait jamais, sans que rien ne l'explique.
   *
   * Le nom seul ne suffit donc pas : on ouvre l'éditeur de zone, déjà
   * rempli de ce qui vient d'être tapé, pour définir le secteur ou les
   * communes. La zone créée est ensuite sélectionnée automatiquement.
   */
  async function saveNewZone(value: ZoneFormValue) {
    setCreatingZone(true);
    const result = await saveZoneAction(value);
    setCreatingZone(false);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    onZoneCreated(result.zone);
    setZoneIds((current) => [...current, result.zone.id]);
    setZoneQuery("");
    setZoneDraftName(null);
    notify.success("Zone créée.");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (zoneIds.length === 0) {
      notify.error("Sélectionnez au moins une zone.");
      return;
    }
    if (startType === "Adresse personnalisée" && !startAddress) {
      notify.error("Choisissez une adresse de départ dans les suggestions.");
      return;
    }

    setSaving(true);
    onSave({
      id: tour?.id,
      name: name.trim(),
      recurrence: isRecurring ? recurrence : "Une seule fois",
      day: isRecurring && recurrence !== "Tous les mois" ? day : weekdayFromDateId(date),
      dateId: needsAnchorDate ? date : null,
      startTime,
      endTime,
      zoneIds,
      status,
      startType,
      startAddress: startType === "Adresse personnalisée" ? (startAddress?.label ?? null) : null,
      startLatitude: startType === "Adresse personnalisée" ? (startAddress?.latitude ?? null) : null,
      startLongitude: startType === "Adresse personnalisée" ? (startAddress?.longitude ?? null) : null,
      maxStops: maxStops.trim() ? Number(maxStops) : null,
      note: note.trim(),
    });
  }

  const segment = (active: boolean) => `flex min-h-10 items-center justify-center rounded-md px-4 text-sm font-medium transition ${active ? "bg-animeo-surface text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"}`;

  return (
    <>
      <Modal
        title={tour ? "Modifier la tournée" : "Nouvelle tournée"}
        meta="Consultations à domicile"
        description="Une ou plusieurs zones, un rythme, un point de départ."
        onClose={guardedClose}
        onSubmit={handleSubmit}
        size="md"
        footer={
          <>
            {tour && onDelete ? (
              <Button type="button" variant="danger" onClick={() => setDeleteConfirmOpen(true)} icon={<Trash2 aria-hidden="true" className="h-4 w-4" />} className="sm:mr-auto">
                Supprimer la tournée
              </Button>
            ) : null}
            <Button type="button" variant="secondary" data-cancel onClick={guardedClose}>Annuler</Button>
            <Button type="submit" disabled={saving} icon={<Check aria-hidden="true" className="h-4 w-4" />}>{saving ? "Enregistrement…" : tour ? "Enregistrer" : "Créer la tournée"}</Button>
          </>
        }
      >
        <ModalSection title="Tournée">
          <div className="grid gap-4">
            <Field label="Nom de la tournée">
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex. Secteur Dieppe" className={inputClassName} required />
            </Field>

            <Field label="Zones">
              <input
                value={zoneQuery}
                onChange={(event) => setZoneQuery(event.target.value)}
                placeholder="Rechercher ou créer une zone"
                className={inputClassName}
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {filteredZones.map((zone) => {
                  const selected = zoneIds.includes(zone.id);
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={() => toggleZone(zone.id)}
                      aria-pressed={selected}
                      className={`min-h-10 rounded-full border px-3.5 text-sm font-medium transition ${selected ? "border-animeo bg-animeo-soft text-animeo-dark" : "border-animeo-border bg-animeo-surface text-animeo-muted hover:text-animeo-dark"}`}
                    >
                      {zone.name}
                    </button>
                  );
                })}
              </div>
              {zoneQuery.trim() && !exactZoneMatch ? (
                <Button type="button" variant="secondary" size="sm" onClick={() => setZoneDraftName(zoneQuery.trim())} disabled={creatingZone} icon={<Plus aria-hidden="true" className="h-4 w-4" />} className="mt-2">
                  {creatingZone ? "Création…" : `Créer la zone "${zoneQuery.trim()}"`}
                </Button>
              ) : null}
              {zoneIds.length === 0 ? <p className="mt-1.5 text-xs font-medium text-animeo-danger">Sélectionnez au moins une zone.</p> : null}
            </Field>
          </div>
        </ModalSection>

        <ModalSection title="Quand">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <div role="group" aria-label="Type de tournée" className="inline-grid grid-cols-2 rounded-lg bg-animeo-bg p-[3px]">
                <button type="button" onClick={() => setIsRecurring(true)} aria-pressed={isRecurring} className={segment(isRecurring)}>Récurrente</button>
                <button type="button" onClick={() => setIsRecurring(false)} aria-pressed={!isRecurring} className={segment(!isRecurring)}>Ponctuelle</button>
              </div>
            </div>

            {isRecurring ? (
              <>
                <Field label="Récurrence">
                  <select value={recurrence} onChange={(event) => setRecurrence(event.target.value as Tour["recurrence"])} className={inputClassName}>
                    <option value="Toutes les semaines">Toutes les semaines</option>
                    <option value="Toutes les deux semaines">Une semaine sur deux</option>
                    <option value="Tous les mois">Tous les mois</option>
                  </select>
                </Field>
                {recurrence !== "Tous les mois" ? (
                  <Field label="Jour">
                    <select value={day} onChange={(event) => setDay(event.target.value)} className={inputClassName}>
                      {days.map((item) => <option key={item} value={item}>{item.toLocaleLowerCase("fr-FR")}</option>)}
                    </select>
                  </Field>
                ) : null}
              </>
            ) : null}

            {needsAnchorDate ? (
              <Field label={isRecurring ? "Date de la première occurrence" : "Date"}>
                <DateInput value={date} onChange={(event) => setDate(event.target.value)} className={inputClassName} required />
              </Field>
            ) : null}

            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <Field label="Heure de début">
                <TimeInput value={startTime} onChange={(event) => setStartTime(event.target.value)} className={inputClassName} required />
              </Field>
              <Field label="Heure de fin">
                <TimeInput value={endTime} onChange={(event) => setEndTime(event.target.value)} className={inputClassName} required />
              </Field>
            </div>
          </div>
        </ModalSection>

        <ModalSection title="Point de départ">
          <div role="group" aria-label="Point de départ" className="inline-grid grid-cols-2 rounded-lg bg-animeo-bg p-[3px]">
            <button type="button" onClick={() => setStartType("Cabinet")} aria-pressed={startType === "Cabinet"} className={segment(startType === "Cabinet")}>{departureLabel}</button>
            <button type="button" onClick={() => setStartType("Adresse personnalisée")} aria-pressed={startType === "Adresse personnalisée"} className={segment(startType === "Adresse personnalisée")}>Autre adresse</button>
          </div>
          {startType === "Adresse personnalisée" ? (
            <div className="mt-3">
              <AddressAutocomplete
                value={startAddressQuery}
                onQueryChange={(value) => { setStartAddressQuery(value); setStartAddress(null); }}
                onSelect={(result) => { setStartAddress(result); setStartAddressQuery(result.label); }}
                placeholder="Rechercher une adresse"
                inputClassName={inputClassName}
              />
            </div>
          ) : null}
        </ModalSection>

        <ModalMoreOptions id="tour-options" hint="Nombre d’arrêts, statut, note" defaultOpen={Boolean(maxStops.trim() || note.trim()) || status !== "Active"}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Arrêts au plus">
              <input type="number" min={1} value={maxStops} onChange={(event) => setMaxStops(event.target.value)} placeholder="Aucune limite" className={inputClassName} />
            </Field>
            <div>
              <span id="tour-status-label" className="mb-2 block text-sm font-bold text-animeo-dark">Statut</span>
              <span className="flex min-h-11 items-center gap-3">
                <Switch checked={status === "Active"} onChange={(checked) => setStatus(checked ? "Active" : "Inactive")} labelledBy="tour-status-label tour-status-value" />
                <span id="tour-status-value" className="text-sm text-animeo-dark">{status === "Active" ? "Active" : "Inactive"}</span>
              </span>
            </div>
          </div>
          <Field label="Note">
            <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ex. l'écurie n'ouvre qu'à 14 h" rows={2} className={`${inputClassName} h-auto py-2.5`} />
          </Field>
        </ModalMoreOptions>
      </Modal>

      {zoneDraftName !== null ? (
        <ZoneModal defaultName={zoneDraftName} onClose={() => setZoneDraftName(null)} onSave={saveNewZone} />
      ) : null}

      {tour && onDelete && deleteConfirmOpen ? (
        <ConfirmModal
          title="Supprimer cette tournée ?"
          message={
            tour.appointmentCount > 0
              ? `« ${tour.name} » contient ${tour.appointmentCount} rendez-vous à sa prochaine occurrence. Ils resteront dans votre agenda mais ne seront plus rattachés à une tournée. Cette action est irréversible.`
              : `« ${tour.name} » sera définitivement supprimée. Cette action est irréversible.`
          }
          confirmLabel="Supprimer la tournée"
          onConfirm={() => onDelete(tour)}
          onClose={() => setDeleteConfirmOpen(false)}
        />
      ) : null}
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-bold text-animeo-dark">{label}</span>
      {children}
    </label>
  );
}
