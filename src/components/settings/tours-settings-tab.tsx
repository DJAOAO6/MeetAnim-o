"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { Field, SectionTitle, Toggle, inputClassName } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { TourModal, type TourFormValue } from "@/components/tours/tour-modal";
import { ZonesPanel } from "@/components/tours/zones-panel";
import { ZoneModal, type ZoneFormValue } from "@/components/tours/zone-modal";
import { notify } from "@/lib/notify";
import { deleteTourAction, deleteZoneAction, reassignAndDeleteZoneAction, saveTourAction, saveZoneAction, toggleTourStatusAction } from "@/lib/tours-actions";
import { deleteSavedPlaceAction, updateTourPreferencesAction, upsertSavedPlaceAction } from "@/lib/tour-runs-actions";
import { recurrenceMentions } from "@/lib/tour-schedule";
import type { Tour, Zone } from "@/data/tours";
import type { SavedPlaceView, TourPreferencesView } from "@/lib/tour-runs";
import type { GeocodedAddress } from "@/data/geocoding";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-provider";
import { TimeInput } from "@/components/ui/date-time-input";

type ToursSettingsTabProps = {
  initialTours: Tour[];
  initialZones: Zone[];
  initialSavedPlaces: SavedPlaceView[];
  initialPreferences: TourPreferencesView;
  departureKnown: boolean;
  departureLabel: string;
  // Phase 4 (unification des tournées) : nombre de journées déjà posées à
  // l'avance pour chaque motif — la récurrence n'est jamais un réglage sans
  // effet visible (getUpcomingGeneratedCounts, tour-runs.ts).
  upcomingGeneratedCounts: Record<string, number>;
};

// "Chaque jeudi, 9h-16h30" plutôt que "Toutes les semaines" en toutes
// lettres — recurrenceMentions (tour-runs.ts) déjà utilisée par la liste de
// journées, réutilisée telle quelle plutôt que reformulée ici.
function formatTourSchedule(tour: Tour): string {
  const dayPart = tour.recurrence === "Une seule fois"
    ? (tour.dateId ?? tour.day.toLocaleLowerCase("fr-FR"))
    : (recurrenceMentions[tour.recurrence]?.(tour.day) ?? tour.day.toLocaleLowerCase("fr-FR"));
  return `${dayPart} · ${tour.startTime} – ${tour.endTime}`;
}

export function ToursSettingsTab({ initialTours, initialZones, initialSavedPlaces, initialPreferences, departureKnown, departureLabel, upcomingGeneratedCounts }: ToursSettingsTabProps) {
  const router = useRouter();
  const [tours, setTours] = useState(initialTours);
  const [zones, setZones] = useState(initialZones);
  const [tourModal, setTourModal] = useState<{ open: boolean; tour?: Tour }>({ open: false });
  const [zonesPanelOpen, setZonesPanelOpen] = useState(false);
  const [zoneModal, setZoneModal] = useState<{ open: boolean; zone?: Zone } | null>(null);

  function zoneNamesFor(tour: Tour): string {
    const names = tour.zoneIds.map((id) => zones.find((zone) => zone.id === id)?.name).filter((name): name is string => Boolean(name));
    return names.length > 0 ? names.join(", ") : "aucune zone";
  }

  async function handleSaveTour(value: TourFormValue) {
    const result = await saveTourAction(value);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setTours((current) => (current.some((item) => item.id === result.tour.id) ? current.map((item) => (item.id === result.tour.id ? result.tour : item)) : [...current, result.tour]));
    notify.success(value.id ? "Tournée modifiée." : "Tournée créée.");
    setTourModal({ open: false });
    // Une tournée créée/modifiée peut changer les journées déjà générées
    // (nouveau motif actif, jour/horaire changé) — router.refresh() les
    // recompte (getUpcomingGeneratedCounts, chargée par la page serveur).
    router.refresh();
  }

  async function handleDeleteTour(tour: Tour) {
    const result = await deleteTourAction(tour.id);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setTours((current) => current.filter((item) => item.id !== tour.id));
    notify.success("Tournée supprimée.");
    setTourModal({ open: false });
  }

  async function toggleStatus(tour: Tour) {
    const result = await toggleTourStatusAction(tour.id);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setTours((current) => current.map((item) => (item.id === result.tour.id ? result.tour : item)));
    notify.success(result.tour.status === "Active" ? "Tournée activée." : "Tournée désactivée.");
  }

  async function handleSaveZone(value: ZoneFormValue) {
    const result = await saveZoneAction(value);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setZones((current) => (current.some((item) => item.id === result.zone.id) ? current.map((item) => (item.id === result.zone.id ? result.zone : item)) : [...current, result.zone]));
    notify.success(value.id ? "Zone modifiée." : "Zone créée.");
    setZoneModal(null);
  }

  async function handleDeleteZone(zone: Zone) {
    const result = await deleteZoneAction(zone.id);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setZones((current) => current.filter((item) => item.id !== zone.id));
    notify.success("Zone supprimée.");
  }

  async function handleReassignAndDelete(zoneId: string, targetZoneId: string) {
    const result = await reassignAndDeleteZoneAction(zoneId, targetZoneId);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setZones((current) => current.filter((item) => item.id !== zoneId));
    setTours((current) => current.map((tour) => (tour.zoneIds.includes(zoneId) ? { ...tour, zoneIds: tour.zoneIds.map((id) => (id === zoneId ? targetZoneId : id)) } : tour)));
    notify.success("Zone réassignée puis supprimée.");
  }

  return (
    <div className="space-y-10">
      <div>
        <SectionTitle
          title="Tournées récurrentes"
          description="Un motif pose les dates à l’avance — les rendez-vous à domicile viennent ensuite s’y placer."
          action={
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => setZonesPanelOpen(true)}>Zones ({zones.length})</Button>
              <Button type="button" onClick={() => setTourModal({ open: true })} icon={<Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.75} />}>Nouvelle tournée</Button>
            </div>
          }
        />
        <div className="space-y-3">
          {tours.length === 0 ? (
            <p className="text-sm text-animeo-muted">Aucune tournée récurrente pour l’instant.</p>
          ) : (
            tours.map((tour) => {
              const generatedCount = upcomingGeneratedCounts[tour.id] ?? 0;
              return (
                <Card key={tour.id} className="p-5 sm:p-6">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-black ${tour.status === "Active" ? "bg-animeo-positive-soft text-animeo-positive" : "bg-animeo-border-soft text-animeo-muted"}`}>{tour.status === "Active" ? "Active" : "Inactive"}</span>
                        {generatedCount > 0 ? (
                          <span className="rounded-full bg-animeo-soft px-2.5 py-1 text-xs font-black text-animeo-dark">
                            {generatedCount} journée{generatedCount > 1 ? "s" : ""} déjà générée{generatedCount > 1 ? "s" : ""}
                          </span>
                        ) : null}
                      </div>
                      <h3 className="text-lg font-black text-animeo-dark">{tour.name}</h3>
                      <p className="mt-1 text-sm text-animeo-muted">{formatTourSchedule(tour)} · secteur {zoneNamesFor(tour)}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button type="button" variant="secondary" onClick={() => setTourModal({ open: true, tour })} icon={<Pencil aria-hidden="true" className="h-4 w-4" />}>Modifier</Button>
                      <Button type="button" variant="secondary" onClick={() => toggleStatus(tour)}>{tour.status === "Active" ? "Désactiver" : "Activer"}</Button>
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
        <p className="mt-5 rounded-2xl bg-animeo-soft p-4 text-sm text-animeo-dark">
          <strong>Rappel :</strong> une zone regroupe des villes et codes postaux ; une tournée récurrente associe une ou plusieurs zones à un rythme et des horaires — les journées datées se posent ensuite automatiquement.{" "}
          <Link href="/dashboard/tournees" className="font-extrabold underline">Voir mes journées de tournée →</Link>
        </p>
      </div>

      <SavedPlacesSection savedPlaces={initialSavedPlaces} />
      <TourPreferencesSection initialPreferences={initialPreferences} savedPlaces={initialSavedPlaces} departureKnown={departureKnown} departureLabel={departureLabel} />

      {tourModal.open ? (
        <TourModal
          tour={tourModal.tour}
          zones={zones}
          departureLabel={departureLabel}
          onClose={() => setTourModal({ open: false })}
          onSave={handleSaveTour}
          onZoneCreated={(zone) => setZones((current) => [...current, zone])}
          onDelete={tourModal.tour ? handleDeleteTour : undefined}
        />
      ) : null}

      {zonesPanelOpen ? (
        <ZonesPanel
          zones={zones}
          tours={tours}
          onClose={() => setZonesPanelOpen(false)}
          onNewZone={() => setZoneModal({ open: true })}
          onEditZone={(zone) => setZoneModal({ open: true, zone })}
          onDeleteZone={handleDeleteZone}
          onReassignAndDelete={handleReassignAndDelete}
        />
      ) : null}

      {zoneModal?.open ? <ZoneModal zone={zoneModal.zone} onClose={() => setZoneModal(null)} onSave={handleSaveZone} /> : null}
    </div>
  );
}

const placeTypeLabels = { CABINET: "Cabinet", HOME: "Domicile", CLINIC: "Clinique", STABLE: "Écurie", OTHER: "Autre" } as const;

function SavedPlacesSection({ savedPlaces }: { savedPlaces: SavedPlaceView[] }) {
  const confirm = useConfirm();
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [type, setType] = useState<keyof typeof placeTypeLabels>("OTHER");
  const [query, setQuery] = useState("");
  const [address, setAddress] = useState<GeocodedAddress | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleAdd() {
    if (!label.trim() || !address) return;
    setSaving(true);
    const result = await upsertSavedPlaceAction({ label: label.trim(), type, address: address.label, latitude: address.latitude, longitude: address.longitude });
    setSaving(false);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    notify.success("Lieu ajouté.");
    setLabel("");
    setQuery("");
    setAddress(null);
    setFormOpen(false);
    // Recharge les données serveur (nécessaire pour obtenir le vrai id du
    // lieu créé — indispensable pour pouvoir le supprimer ensuite).
    router.refresh();
  }

  async function handleDelete(id: string) {
    const place = savedPlaces.find((candidate) => candidate.id === id);
    const ok = await confirm({
      title: "Supprimer ce lieu ?",
      message: `« ${place?.label ?? "Ce lieu"} » ne sera plus proposé comme départ ou arrivée des tournées.`,
      confirmLabel: "Supprimer",
    });
    if (!ok) return;
    const result = await deleteSavedPlaceAction(id);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    notify.success("Lieu supprimé.");
    router.refresh();
  }

  return (
    <div>
      <SectionTitle title="Lieux favoris" description="Cabinet, domicile, clinique partenaire... utilisables comme départ ou arrivée d’une tournée." action={<Button type="button" variant="secondary" onClick={() => setFormOpen((current) => !current)} icon={formOpen ? undefined : <Plus aria-hidden="true" className="h-4 w-4" />}>{formOpen ? "Annuler" : "Ajouter un lieu"}</Button>} />

      {formOpen ? (
        <Card className="mb-4 p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom"><input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Ex. Domicile" className={inputClassName} /></Field>
            <Field label="Type">
              <select value={type} onChange={(event) => setType(event.target.value as keyof typeof placeTypeLabels)} className={inputClassName}>
                {Object.entries(placeTypeLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Adresse">
                <AddressAutocomplete value={query} onQueryChange={(value) => { setQuery(value); setAddress(null); }} onSelect={setAddress} placeholder="Rechercher une adresse" inputClassName={inputClassName} />
              </Field>
            </div>
          </div>
                    <Button type="button" onClick={handleAdd} disabled={!label.trim() || !address || saving} className="mt-4">
            {saving ? "Ajout…" : "Ajouter"}
          </Button>
        </Card>
      ) : null}

      {savedPlaces.length === 0 ? (
        <p className="text-sm text-animeo-muted">Aucun lieu favori pour l’instant.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {savedPlaces.map((place) => (
            <Card key={place.id} className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="text-sm font-black text-animeo-dark">{place.label} <span className="ml-1 rounded-full bg-animeo-bg px-2 py-0.5 text-xs font-black text-animeo-muted">{(placeTypeLabels as Record<string, string>)[place.type] ?? place.type}</span></p>
                <p className="truncate text-xs font-semibold text-animeo-muted">{place.address}</p>
              </div>
                            <IconButton variant="danger" label={`Supprimer ${place.label}`} tooltip="Supprimer" onClick={() => handleDelete(place.id)} tooltipAlign="end">
                <Trash2 aria-hidden="true" className="h-5 w-5" />
              </IconButton>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function TourPreferencesSection({ initialPreferences, savedPlaces, departureKnown, departureLabel }: { initialPreferences: TourPreferencesView; savedPlaces: SavedPlaceView[]; departureKnown: boolean; departureLabel: string }) {
  const [prefs, setPrefs] = useState(initialPreferences);
  const [saving, setSaving] = useState(false);

  async function save(next: TourPreferencesView) {
    setPrefs(next);
    setSaving(true);
    const result = await updateTourPreferencesAction({
      defaultStartType: next.defaultStartType as "CABINET" | "HOME" | "FAVORITE" | "CUSTOM" | "CURRENT_LOCATION" | "LAST_APPOINTMENT" | "SAME_AS_START",
      defaultStartSavedPlaceId: next.defaultStartSavedPlaceId,
      defaultEndType: next.defaultEndType as "CABINET" | "HOME" | "FAVORITE" | "CUSTOM" | "CURRENT_LOCATION" | "LAST_APPOINTMENT" | "SAME_AS_START",
      defaultEndSavedPlaceId: next.defaultEndSavedPlaceId,
      returnToStart: next.returnToStart,
      safetyBufferMinutes: next.safetyBufferMinutes,
      lunchBreakEnabled: next.lunchBreakEnabled,
      lunchBreakStart: next.lunchBreakStart,
      lunchBreakEnd: next.lunchBreakEnd,
      workHoursStart: next.workHoursStart,
      workHoursEnd: next.workHoursEnd,
      optimizationPreference: next.optimizationPreference as "TIME" | "DISTANCE" | "BALANCED",
      avoidTolls: next.avoidTolls,
      avoidHighways: next.avoidHighways,
      avoidFerries: next.avoidFerries,
    });
    setSaving(false);
    if (!result.ok) notify.error(result.error);
  }

  return (
    <div>
      <SectionTitle title="Éditeur de tournées — réglages par défaut" description="Valeurs de départ pour chaque nouvelle tournée — chaque tournée peut ensuite les modifier ponctuellement sans toucher à ces réglages." />
      <Card className="space-y-5 p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Départ par défaut">
            <select value={prefs.defaultStartType} disabled={saving} onChange={(event) => save({ ...prefs, defaultStartType: event.target.value })} className={inputClassName}>
              {departureKnown ? <option value="CABINET">{departureLabel}</option> : null}
              {savedPlaces.filter((place) => place.type === "HOME").map((place) => <option key={place.id} value={place.id}>{place.label}</option>)}
            </select>
          </Field>
          <Field label="Arrivée par défaut">
            <select value={prefs.defaultEndType} disabled={saving} onChange={(event) => save({ ...prefs, defaultEndType: event.target.value })} className={inputClassName}>
              {departureKnown ? <option value="CABINET">{departureLabel}</option> : null}
              {savedPlaces.filter((place) => place.type === "HOME").map((place) => <option key={place.id} value={place.id}>{place.label}</option>)}
              <option value="SAME_AS_START">Même que le départ</option>
            </select>
          </Field>
        </div>

        <Toggle checked={prefs.returnToStart} onChange={(checked) => save({ ...prefs, returnToStart: checked })} label="Retour automatique au départ" disabled={saving} />

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Temps de sécurité entre RDV">
            <select value={prefs.safetyBufferMinutes} disabled={saving} onChange={(event) => save({ ...prefs, safetyBufferMinutes: Number(event.target.value) })} className={inputClassName}>
              {[0, 5, 10, 15, 20, 30].map((minutes) => <option key={minutes} value={minutes}>{minutes === 0 ? "Aucun" : `${minutes} min`}</option>)}
            </select>
          </Field>
          <Field label="Horaires de travail — début"><TimeInput value={prefs.workHoursStart} disabled={saving} onChange={(event) => save({ ...prefs, workHoursStart: event.target.value })} className={inputClassName} /></Field>
          <Field label="Horaires de travail — fin"><TimeInput value={prefs.workHoursEnd} disabled={saving} onChange={(event) => save({ ...prefs, workHoursEnd: event.target.value })} className={inputClassName} /></Field>
        </div>

        <div>
          <Toggle checked={prefs.lunchBreakEnabled} onChange={(checked) => save({ ...prefs, lunchBreakEnabled: checked })} label="Pause déjeuner" disabled={saving} />
          {prefs.lunchBreakEnabled ? (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field label="Début"><TimeInput value={prefs.lunchBreakStart} disabled={saving} onChange={(event) => save({ ...prefs, lunchBreakStart: event.target.value })} className={inputClassName} /></Field>
              <Field label="Fin"><TimeInput value={prefs.lunchBreakEnd} disabled={saving} onChange={(event) => save({ ...prefs, lunchBreakEnd: event.target.value })} className={inputClassName} /></Field>
            </div>
          ) : null}
        </div>

        <Field label="Optimisation préférée">
          <select value={prefs.optimizationPreference} disabled={saving} onChange={(event) => save({ ...prefs, optimizationPreference: event.target.value })} className={inputClassName}>
            <option value="BALANCED">Équilibrée</option>
            <option value="TIME">Temps</option>
            <option value="DISTANCE">Distance</option>
          </select>
        </Field>

        <div className="flex flex-wrap gap-4">
          <Toggle checked={prefs.avoidTolls} onChange={(checked) => save({ ...prefs, avoidTolls: checked })} label="Éviter les péages" compact disabled={saving} />
          <Toggle checked={prefs.avoidHighways} onChange={(checked) => save({ ...prefs, avoidHighways: checked })} label="Éviter les autoroutes" compact disabled={saving} />
          <Toggle checked={prefs.avoidFerries} onChange={(checked) => save({ ...prefs, avoidFerries: checked })} label="Éviter les ferries" compact disabled={saving} />
        </div>
      </Card>
    </div>
  );
}
