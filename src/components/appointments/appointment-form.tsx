"use client";

import { moveConfirmCopy } from "@/components/appointments/appointment-labels";
import { useEffect, useState, type FormEvent } from "react";
import { Field, fieldDescribedBy, inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-provider";
import { useUnsavedChangesWarning } from "@/components/ui/unsaved-changes-warning";
import { appointmentStatusLabels, type Appointment, type AppointmentStatus } from "@/data/appointments";
import type { ClientPickerOption } from "@/data/clients";
import { streetLineOf, type GeocodedAddress } from "@/data/geocoding";
import { useAppointments } from "@/components/appointments/appointments-context";
import { animalSpeciesList, type AnimalSpecies } from "@/data/species";
import { checkGeographicWarningAction, type GeoWarning, type SaveAppointmentInput } from "@/lib/appointments-actions";
import { toLocalDateId } from "@/lib/booking-validation";
import { formatGeoWarningMessage } from "@/lib/tour-estimate";
import { notify } from "@/lib/notify";
import { durationOptions } from "@/data/durations";
import { ArrowLeft } from "lucide-react";
import { DateInput, TimeInput } from "@/components/ui/date-time-input";
import { deNom } from "@/lib/format";

const dayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/** « vendredi 5 décembre » pour une date AAAA-MM-JJ (midi : pas de bascule de fuseau). */
function formatDay(dateId: string): string {
  return dayFormatter.format(new Date(`${dateId.slice(0, 10)}T12:00:00`));
}

export function AppointmentForm({ appointment, clients, defaultDate, onSave, onBack, backLabel = "Tous les rendez-vous", onDirtyChange }: {
  appointment?: Appointment;
  clients: ClientPickerOption[];
  // Jour pré-sélectionné dans l'agenda au moment du clic sur "Nouveau
  // rendez-vous" (vue Jour/Semaine/Mois/Année) — voir AgendaView. Ignoré en
  // modification (la date existante du rendez-vous prime toujours).
  defaultDate?: string;
  onSave: (input: SaveAppointmentInput) => Promise<{ ok: boolean; error?: string }>;
  onBack: () => void;
  backLabel?: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const confirm = useConfirm();
  const { services } = useAppointments();
  const [draft, setDraft] = useState<Omit<Appointment, "id">>(() => appointment ?? {
    date: defaultDate ?? toLocalDateId(new Date()),
    start: "09:00",
    duration: 60,
    clientId: undefined,
    clientName: "",
    animalId: undefined,
    animalName: "",
    animalSpecies: undefined,
    serviceName: "Ostéopathie canine",
    mode: "cabinet",
    location: "Cabinet",
    price: 60,
    status: "confirmed",
    notes: "",
  });
  const [addressLine, setAddressLine] = useState(() => (appointment?.mode === "home" ? appointment.location : ""));
  const [addressExtra, setAddressExtra] = useState("");
  const [postalCode, setPostalCode] = useState(() => appointment?.postalCode ?? "");
  const [city, setCity] = useState(() => appointment?.city ?? "");
  // Géocodage de l'adresse (bonus pour l'avertissement d'incompatibilité
  // géographique ci-dessous) : effacé dès que le texte est retapé après une
  // sélection, jamais gardé pour une adresse qui a changé sans être
  // re-sélectionnée — même règle que updateAddressQuery côté réservation
  // publique (details-step.tsx).
  const [coordinates, setCoordinates] = useState<{ latitude?: number; longitude?: number }>(() => ({ latitude: appointment?.latitude, longitude: appointment?.longitude }));
  const [geoWarnings, setGeoWarnings] = useState<GeoWarning[]>([]);
  const [animalMode, setAnimalMode] = useState<"existing" | "freeform">(appointment?.animalId ? "existing" : "freeform");
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const [initialSnapshot, setInitialSnapshot] = useState(() => JSON.stringify({ draft, addressLine, addressExtra, postalCode, city }));
  const isDirty = JSON.stringify({ draft, addressLine, addressExtra, postalCode, city }) !== initialSnapshot;
  const { guard } = useUnsavedChangesWarning(isDirty);
  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  function handleBack() {
    guard(onBack);
  }

  function update<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  const selectedClient = clients.find((client) => client.id === draft.clientId);
  const selectedClientAnimals = selectedClient?.animals ?? [];
  const clientMatches = (draft.clientName.trim().length > 0
    ? clients.filter((client) => `${client.firstName} ${client.lastName}`.toLocaleLowerCase("fr-FR").includes(draft.clientName.trim().toLocaleLowerCase("fr-FR")))
    : clients
  ).slice(0, 6);

  function selectClient(client: ClientPickerOption) {
    const fullName = `${client.firstName} ${client.lastName}`;
    const firstAnimal = client.animals[0];
    setDraft((current) => ({
      ...current,
      clientId: client.id,
      clientName: fullName,
      animalId: firstAnimal?.id,
      animalName: firstAnimal?.name ?? "",
      animalSpecies: (firstAnimal?.species as AnimalSpecies) ?? undefined,
    }));
    setAnimalMode(firstAnimal ? "existing" : "freeform");
    setClientPickerOpen(false);
    if (draft.mode === "home") {
      setAddressLine((current) => current || client.address);
    }
  }

  function clearClient() {
    setDraft((current) => ({ ...current, clientId: undefined, animalId: undefined, animalName: "", animalSpecies: undefined }));
    setAnimalMode("freeform");
  }

  function chooseAnimal(animalId: string) {
    const animal = selectedClientAnimals.find((item) => item.id === animalId);
    if (!animal) return;
    setAnimalMode("existing");
    setDraft((current) => ({ ...current, animalId: animal.id, animalName: animal.name, animalSpecies: animal.species as AnimalSpecies }));
  }

  function switchToNewAnimal() {
    setAnimalMode("freeform");
    setDraft((current) => ({ ...current, animalId: undefined, animalName: "", animalSpecies: undefined }));
  }

  function handleModeChange(nextMode: Appointment["mode"]) {
    update("mode", nextMode);
    // Le tarif suit le lieu, comme dans le formulaire complet (recette du
    // 2026-12-15, QA-03, décision de Loïc) : passé à domicile, un rendez-vous
    // prend le tarif domicile de sa prestation. Modifiable ensuite.
    const service = services.find((item) => item.name === draft.serviceName);
    if (service) update("price", nextMode === "home" ? service.homePrice : service.cabinetPrice);
    if (nextMode === "home" && selectedClient) {
      setAddressLine((current) => current || selectedClient.address);
    }
  }

  function applySelectedAddress(result: GeocodedAddress) {
    setAddressLine(streetLineOf(result));
    setPostalCode(result.postcode);
    setCity(result.city);
    setCoordinates({ latitude: result.latitude, longitude: result.longitude });
  }

  function updateAddressQuery(next: string) {
    setAddressLine(next);
    setCoordinates((current) => (current.latitude !== undefined ? {} : current));
  }

  function composeLocation(): string {
    if (draft.mode === "cabinet") return "Cabinet";
    const line1 = [addressLine.trim(), addressExtra.trim() ? `(${addressExtra.trim()})` : ""].filter(Boolean).join(" ");
    const line2 = [postalCode.trim(), city.trim()].filter(Boolean).join(" ");
    return [line1, line2].filter(Boolean).join(", ");
  }

  // Avertissement d'incompatibilité géographique (refonte tournées, phase
  // 3.3) : purement indicatif, recalculé pendant la saisie (avant
  // l'enregistrement, pour que la praticienne puisse encore ajuster
  // l'horaire) dès que la position réelle du rendez-vous est connue.
  // Débounce léger : évite un aller-retour serveur à chaque frappe sur
  // l'heure ou la durée.
  useEffect(() => {
    if (draft.mode !== "home" || coordinates.latitude === undefined || coordinates.longitude === undefined) {
      // queueMicrotask : évite d'appeler setState de façon synchrone au corps
      // de l'effet (même convention que schedule-step.tsx et
      // src/components/clients/client-profile.tsx).
      queueMicrotask(() => setGeoWarnings([]));
      return;
    }
    let cancelled = false;
    const timeout = setTimeout(() => {
      checkGeographicWarningAction({
        date: draft.date,
        start: draft.start,
        duration: draft.duration,
        mode: draft.mode,
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        excludeId: appointment?.id,
      })
        .then((warnings) => { if (!cancelled) setGeoWarnings(warnings); })
        .catch(() => { if (!cancelled) setGeoWarnings([]); });
    }, 400);
    return () => { cancelled = true; clearTimeout(timeout); };
  }, [draft.mode, draft.date, draft.start, draft.duration, coordinates.latitude, coordinates.longitude, appointment?.id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    // Annuler ou décaler un rendez-vous existant : le client en est touché,
    // la confirmation est obligatoire (une date modifiée par mégarde ne
    // passe plus inaperçue).
    if (appointment) {
      const cancelling = draft.status === "cancelled" && appointment.status !== "cancelled";
      const moved = draft.date.slice(0, 10) !== appointment.date.slice(0, 10) || draft.start !== appointment.start;
      if (cancelling) {
        const ok = await confirm({
          title: "Annuler ce rendez-vous ?",
          message: `${appointment.animalName} (${appointment.clientName}), le ${formatDay(appointment.date)} à ${appointment.start}. Le créneau redeviendra libre.`,
          confirmLabel: "Annuler le rendez-vous",
          cancelLabel: "Garder",
        });
        if (!ok) return;
      } else if (moved) {
        const ok = await confirm({
          ...moveConfirmCopy(appointment.status),
          message: `${appointment.animalName} (${appointment.clientName})
Du ${formatDay(appointment.date)} à ${appointment.start}
Au ${formatDay(draft.date)} à ${draft.start}`,
          destructive: false,
        });
        if (!ok) return;
      }
    }
    setPending(true);
    const result = await onSave({
      id: appointment?.id,
      date: draft.date,
      start: draft.start,
      duration: draft.duration,
      clientId: draft.clientId ?? null,
      clientName: draft.clientName.trim(),
      animalId: draft.animalId ?? null,
      animalName: draft.animalName.trim(),
      animalSpecies: draft.animalSpecies ?? null,
      serviceName: draft.serviceName,
      mode: draft.mode,
      location: composeLocation(),
      postalCode: postalCode.trim() || undefined,
      city: city.trim() || undefined,
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      price: draft.price,
      status: draft.status,
      notes: draft.notes,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error ?? "Une erreur est survenue.");
      return;
    }
    setInitialSnapshot(JSON.stringify({ draft, addressLine, addressExtra, postalCode, city }));
    notify.success(!appointment ? "Rendez-vous créé"
      : draft.status === "cancelled" && appointment.status !== "cancelled" ? "Rendez-vous annulé — le créneau est de nouveau libre."
        : "Rendez-vous modifié");
  }

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <Button type="button" variant="secondary" onClick={handleBack} icon={<ArrowLeft aria-hidden="true" className="h-4 w-4" />} className="mb-5">{backLabel}</Button>
        <h3 className="text-xl font-black text-animeo-dark">{appointment ? `Modifier le rendez-vous ${deNom(appointment.animalName)}` : "Nouveau rendez-vous"}</h3>
        <p className="mt-1 text-sm text-animeo-muted">Le cabinet et le domicile partagent un seul agenda : un créneau déjà pris ne peut pas être réutilisé.</p>

        {error ? <div role="alert" className="mt-4 rounded-xl bg-animeo-danger-soft px-4 py-3 text-sm font-bold text-animeo-danger">{error}</div> : null}

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Client">
              {draft.clientId ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-animeo-border bg-animeo-soft px-3.5 py-2.5">
                  <span className="min-w-0 truncate text-sm font-extrabold text-animeo-dark">{draft.clientName}</span>
                  <Button type="button" variant="secondary" onClick={clearClient} className="shrink-0">Changer</Button>
                </div>
              ) : (
                <div className="relative">
                  <input
                    value={draft.clientName}
                    onChange={(event) => { update("clientName", event.target.value); setClientPickerOpen(true); }}
                    onFocus={() => setClientPickerOpen(true)}
                    onKeyDown={(event) => { if (event.key === "Escape") setClientPickerOpen(false); }}
                    className={inputClassName}
                    placeholder="Nom du client, ou recherchez une fiche existante"
                    autoComplete="off"
                    required
                  />
                  {clientPickerOpen && clientMatches.length > 0 ? (
                    <div className="absolute inset-x-0 top-[calc(100%+4px)] z-10 max-h-56 overflow-y-auto rounded-xl border border-animeo-border bg-white p-1.5 shadow-menu">
                      {clientMatches.map((client) => (
                        <button
                          key={client.id}
                          type="button"
                          onMouseDown={(event) => { event.preventDefault(); selectClient(client); }}
                          className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-animeo-bg"
                        >
                          <span className="font-extrabold text-animeo-dark">{client.firstName} {client.lastName}</span>
                          <span className="text-xs text-animeo-muted">{client.animals.length} animal{client.animals.length > 1 ? "s" : ""}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}
            </Field>
          </div>

          <div className="sm:col-span-2">
            <Field label="Animal">
              {selectedClientAnimals.length > 0 && animalMode === "existing" ? (
                <select
                  value={draft.animalId ?? "__new__"}
                  onChange={(event) => (event.target.value === "__new__" ? switchToNewAnimal() : chooseAnimal(event.target.value))}
                  className={inputClassName}
                >
                  {selectedClientAnimals.map((animal) => <option key={animal.id} value={animal.id}>{animal.name} · {animal.species}</option>)}
                  <option value="__new__">+ Nouvel animal (non enregistré chez ce client)</option>
                </select>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input value={draft.animalName} onChange={(event) => update("animalName", event.target.value)} className={inputClassName} placeholder="Nom de l’animal" required />
                  <select value={draft.animalSpecies ?? "Chien"} onChange={(event) => update("animalSpecies", event.target.value as AnimalSpecies)} className={inputClassName}>
                    {animalSpeciesList.map((species) => <option key={species} value={species}>{species}</option>)}
                  </select>
                  {selectedClientAnimals.length > 0 ? (
                    <Button type="button" variant="secondary" onClick={() => chooseAnimal(selectedClientAnimals[0].id)} icon={<ArrowLeft aria-hidden="true" className="h-4 w-4" />} className="justify-self-start sm:col-span-2">
                      Choisir parmi les animaux de {selectedClient?.firstName}
                    </Button>
                  ) : null}
                </div>
              )}
            </Field>
          </div>

          <div className="sm:col-span-2"><Field label="Prestation"><input value={draft.serviceName} onChange={(event) => update("serviceName", event.target.value)} className={inputClassName} required /></Field></div>
          <Field label="Date"><DateInput data-move-target value={draft.date} onChange={(event) => update("date", event.target.value)} className={inputClassName} required /></Field>
          <Field label="Heure"><TimeInput value={draft.start} onChange={(event) => update("start", event.target.value)} className={inputClassName} required /></Field>
          <Field label="Durée"><select value={draft.duration} onChange={(event) => update("duration", Number(event.target.value))} className={inputClassName}>{durationOptions(draft.duration).map((duration) => <option key={duration} value={duration}>{duration} minutes</option>)}</select></Field>
          <Field label="Statut"><select value={draft.status} onChange={(event) => update("status", event.target.value as AppointmentStatus)} className={inputClassName}>{Object.entries(appointmentStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <Field label="Mode"><select value={draft.mode} onChange={(event) => handleModeChange(event.target.value as Appointment["mode"])} className={inputClassName}><option value="cabinet">Cabinet</option><option value="home">Domicile</option></select></Field>
          <Field label="Prix"><div className="relative"><input type="number" min="0" value={draft.price} onChange={(event) => update("price", Number(event.target.value))} className={`${inputClassName} pr-9`} /><span className="absolute right-3 top-3 text-sm font-black text-animeo-muted">€</span></div></Field>

          {draft.mode === "home" ? (
            <>
              <div className="sm:col-span-2">
                <Field label="Adresse">
                  <AddressAutocomplete value={addressLine} onQueryChange={updateAddressQuery} onSelect={applySelectedAddress} inputClassName={inputClassName} placeholder="12 rue Exemple" required />
                </Field>
              </div>
              <div className="sm:col-span-2"><Field id="appt-form-address-extra" label="Complément d’adresse" hint="Facultatif"><input value={addressExtra} onChange={(event) => setAddressExtra(event.target.value)} className={inputClassName} placeholder="Bâtiment, étage, lieu-dit…" aria-describedby={fieldDescribedBy("appt-form-address-extra", { hasHint: true })} /></Field></div>
              <Field id="appt-form-postal-code" label="Code postal" hint="Facultatif"><input value={postalCode} onChange={(event) => setPostalCode(event.target.value)} className={inputClassName} inputMode="numeric" placeholder="76000" aria-describedby={fieldDescribedBy("appt-form-postal-code", { hasHint: true })} /></Field>
              <Field id="appt-form-city" label="Ville" hint="Facultatif"><input value={city} onChange={(event) => setCity(event.target.value)} className={inputClassName} placeholder="Rouen" aria-describedby={fieldDescribedBy("appt-form-city", { hasHint: true })} /></Field>

              {geoWarnings.length > 0 ? (
                <div className="sm:col-span-2 space-y-2">
                  {geoWarnings.map((warning) => (
                    <div key={warning.direction} role="alert" className="rounded-xl bg-animeo-warning-soft px-3.5 py-2.5 text-sm font-bold text-animeo-danger">
                      {formatGeoWarningMessage(warning.direction, warning.neighborLabel, warning.travelMinutes, warning.gapMinutes)}
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}

          <div className="sm:col-span-2"><Field label="Notes"><textarea value={draft.notes} onChange={(event) => update("notes", event.target.value)} className={textareaClassName} /></Field></div>
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-animeo-border bg-white p-4 sm:flex-row sm:justify-between sm:p-5">
        {appointment && draft.status !== "cancelled" ? <Button type="button" variant="danger" onClick={() => { update("status", "cancelled"); notify.info("Le statut Annulé sera appliqué après enregistrement"); }}>Annuler le rendez-vous</Button> : <span />}
        <Button type="submit" disabled={pending}>{pending ? "Enregistrement…" : appointment ? "Enregistrer les modifications" : "Créer le rendez-vous"}</Button>
      </div>
    </form>
  );
}
