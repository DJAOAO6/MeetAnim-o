"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Building2, Check, ChevronDown, House, MapPin, Plus, Route, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Field, inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { animalSpeciesList, type AnimalSpecies } from "@/data/species";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { ClientSearch } from "@/components/appointments/client-search";
import { useDurationOptions, visitLines, type AppointmentDraft, type AppointmentPlace, type VisitLine } from "@/components/appointments/use-appointment-draft";
import { chainVisitStarts, minutesToTime, timeToMinutes } from "@/lib/booking-validation";
import { appointmentStatusLabels, type AppointmentStatus } from "@/data/appointments";
import { initialsFor } from "@/lib/format";
import { listTourRunsForDateAction, type TourRunOption } from "@/lib/appointment-tour-actions";
import type { ClientPickerOption } from "@/data/clients";
import { streetLineOf, type GeocodedAddress } from "@/data/geocoding";
import type { ServiceSettings } from "@/data/settings";
import { hasCabinet, visitsHomes, type PracticeMode } from "@/lib/practice-mode";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { ModalSection } from "@/components/ui/modal";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import { hasModule } from "@/lib/modules";

/* ------------------------------------------------------------------ 1 */

export function ClientAnimalSection({ draft, clients, multiple = false, onToggleAnimal, onSelectClient, onClearClient, onSelectAnimal, onCreateClient, onCreateAnimal, onUseWithoutFile, onFreeformAnimal }: {
  draft: AppointmentDraft;
  /**
   * Création : plusieurs animaux se cochent (visite, chantier C6). En
   * modification, un rendez-vous garde son animal unique.
   */
  multiple?: boolean;
  onToggleAnimal?: (animal: { id: string; name: string; species: string; breed?: string; age?: string }) => void;
  clients: ClientPickerOption[];
  onSelectClient: (client: ClientPickerOption) => void;
  onClearClient: () => void;
  onSelectAnimal: (animal: { id: string; name: string; species: string; breed?: string; age?: string }) => void;
  onCreateClient: (query: string) => void;
  onCreateAnimal: () => void;
  onUseWithoutFile: (name: string) => void;
  onFreeformAnimal: (name: string, species: AnimalSpecies) => void;
}) {
  const selectedClient = clients.find((client) => client.id === draft.clientId);
  const animals = selectedClient?.animals ?? [];
  const selectedIds = visitLines(draft).map((line) => line.animalId).filter((id): id is string => Boolean(id));
  // Client saisi sans fiche : il a un nom mais aucun identifiant. Son animal
  // se saisit alors librement lui aussi — il n'y a pas de liste où le choisir.
  const freeform = !draft.clientId && draft.clientName.trim().length > 0;

  return (
    <ModalSection title="Client et animal">
      {draft.clientId ? (
        <div className="flex items-center gap-3 rounded-lg border border-animeo-border py-2 pl-3 pr-1.5">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-animeo-bg text-sm font-semibold text-animeo-muted">
            {initialsFor(...splitFullName(draft.clientName))}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-animeo-dark">{draft.clientName}</span>
            <span className="block truncate text-sm text-animeo-muted">
              {[draft.clientPhone, selectedClient?.email].filter(Boolean).join(" · ") || "Aucune coordonnée enregistrée"}
            </span>
          </span>
          <IconButton label="Changer de client" onClick={onClearClient} tooltipAlign="end">
            <X aria-hidden="true" className="h-5 w-5" />
          </IconButton>
        </div>
      ) : freeform ? (
        <div className="flex items-center gap-3 rounded-lg border border-dashed border-animeo-border-strong py-2 pl-3 pr-1.5">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-animeo-muted">
            <UserPlus className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-animeo-dark">{draft.clientName}</span>
            <span className="block text-sm text-animeo-muted">Sans fiche client — seul le nom sera enregistré.</span>
          </span>
          <IconButton label="Choisir un autre client" onClick={onClearClient} tooltipAlign="end">
            <X aria-hidden="true" className="h-5 w-5" />
          </IconButton>
        </div>
      ) : (
        <>
          <ClientSearch clients={clients} onSelect={onSelectClient} onCreate={onCreateClient} onUseWithoutFile={onUseWithoutFile} />
          <Button type="button" variant="ghost" onClick={() => onCreateClient("")} icon={<UserPlus aria-hidden="true" className="h-4 w-4" />} className="mt-2">
            Créer un nouveau client
          </Button>
        </>
      )}

      {freeform ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Nom de l’animal">
            <input
              value={draft.animalName}
              onChange={(event) => onFreeformAnimal(event.target.value, draft.animalSpecies ?? animalSpeciesList[0])}
              className={inputClassName}
              placeholder="Rex"
              required
            />
          </Field>
          <Field label="Espèce">
            <select
              value={draft.animalSpecies ?? animalSpeciesList[0]}
              onChange={(event) => onFreeformAnimal(draft.animalName, event.target.value as AnimalSpecies)}
              className={inputClassName}
            >
              {animalSpeciesList.map((species) => <option key={species} value={species}>{species}</option>)}
            </select>
          </Field>
        </div>
      ) : null}

      {draft.clientId ? (
        <div className="mt-4">
          <p className="mb-2 text-sm text-animeo-muted">
            {multiple && animals.length > 1 ? "Pour quel animal ? Plusieurs à la suite : touchez-les tous, les rendez-vous s’enchaînent." : "Pour quel animal ?"}
          </p>
          <div role="group" aria-label={multiple ? "Animaux du rendez-vous" : "Animal du rendez-vous"} className="flex flex-wrap gap-2">
            {animals.map((animal) => {
              const selected = multiple ? selectedIds.includes(animal.id) : animal.id === draft.animalId;
              const detail = [animal.species, animal.breed, animal.age].filter(Boolean).join(" · ");
              const pillClass = `flex min-h-11 cursor-pointer items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 text-sm font-medium text-animeo-dark transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-animeo ${selected ? "border-animeo bg-animeo-soft ring-1 ring-animeo" : "border-animeo-border bg-animeo-surface hover:border-animeo-border-strong"}`;
              const content = (
                <>
                  <SpeciesAvatar species={animal.species} size={34} />
                  <span className="min-w-0">
                    <span className="block truncate">{animal.name}</span>
                    <span className="sr-only">{detail}</span>
                  </span>
                  {selected ? <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo" /> : null}
                </>
              );
              return multiple ? (
                <label key={animal.id} title={detail} className={pillClass}>
                  <input type="checkbox" checked={selected} onChange={() => onToggleAnimal?.(animal)} className="sr-only" />
                  {content}
                </label>
              ) : (
                <button key={animal.id} type="button" title={detail} aria-pressed={selected} onClick={() => onSelectAnimal(animal)} className={pillClass}>
                  {content}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onCreateAnimal}
              className="flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-animeo-border-strong px-3.5 text-sm font-medium text-animeo-muted transition hover:text-animeo-dark"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Ajouter un animal
            </button>
          </div>
          {animals.length === 0 ? <p className="mt-2 text-sm text-animeo-muted">Aucun animal enregistré pour ce client.</p> : null}
        </div>
      ) : null}
    </ModalSection>
  );
}

/* ------------------------------------------------------------------ 2 */

export type VisitPlanHandlers = {
  onUpdateLine: (index: number, change: Partial<VisitLine>) => void;
  onSelectLineService: (index: number, service: ServiceSettings) => void;
  onMoveLine: (index: number, delta: -1 | 1) => void;
};

export function AppointmentServiceSection({ draft, services, onSelectService, onUpdate, visit }: {
  draft: AppointmentDraft;
  services: ServiceSettings[];
  onSelectService: (service: ServiceSettings) => void;
  onUpdate: (change: Partial<AppointmentDraft>) => void;
  /** Visite (plusieurs animaux cochés) : un déroulé remplace prestation, durée et prix. */
  visit?: VisitPlanHandlers;
}) {
  const durations = useDurationOptions(services, draft.duration);
  const activeServices = services.filter((service) => service.active || service.name === draft.serviceName);
  const lines = visitLines(draft);
  const isVisit = Boolean(visit) && lines.length > 1;

  if (isVisit && visit) {
    return (
      <ModalSection title="Prestations">
        <VisitPlan lines={lines} start={draft.start} services={activeServices} handlers={visit} />
      </ModalSection>
    );
  }

  return (
    <ModalSection title="Prestation">
      {/* Prestation, puis sa durée et son prix, déjà remplis et modifiables. */}
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_8.5rem_7.5rem] [&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-span-1">
        <LabelledField label="Prestation" hideLabel>
          {activeServices.length > 0 ? (
            <select
              value={draft.serviceName}
              onChange={(event) => {
                const service = services.find((item) => item.name === event.target.value);
                if (service) onSelectService(service);
              }}
              className={inputClassName}
              required
            >
              {activeServices.map((service) => <option key={service.id} value={service.name}>{service.name}</option>)}
            </select>
          ) : (
            // Aucune prestation réglée : plutôt qu'un menu vide, on laisse
            // saisir un nom libre pour ne pas bloquer, et on dit où les créer.
            <>
              <input
                value={draft.serviceName}
                onChange={(event) => onUpdate({ serviceName: event.target.value })}
                className={inputClassName}
                placeholder="Nom de la prestation"
                required
              />
              <span className="mt-1.5 block text-xs text-animeo-muted">
                Aucune prestation enregistrée : vous pouvez les créer dans Paramètres › Prestations.
              </span>
            </>
          )}
        </LabelledField>
        <LabelledField label="Durée">
          <select value={draft.duration} onChange={(event) => onUpdate({ duration: Number(event.target.value) })} className={inputClassName}>
            {durations.map((duration) => <option key={duration} value={duration}>{formatDuration(duration)}</option>)}
          </select>
        </LabelledField>
        <LabelledField label="Prix">
          <div className="relative">
            <input
              type="number"
              min="0"
              step="0.01"
              value={draft.price}
              onChange={(event) => onUpdate({ price: Number(event.target.value) })}
              className={`${inputClassName} pr-9`}
            />
            <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-animeo-muted">€</span>
          </div>
        </LabelledField>
      </div>
    </ModalSection>
  );
}

/** Libellé discret au-dessus du champ : la section porte déjà le titre. */
function LabelledField({ label, hideLabel = false, children }: { label: string; hideLabel?: boolean; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className={hideLabel ? "sr-only" : "mb-1.5 block text-sm text-animeo-muted"}>{label}</span>
      {children}
    </label>
  );
}

/**
 * Déroulé d'une visite : un rendez-vous par animal, dans l'ordre (flèches
 * pour le changer), chacun avec sa prestation, sa durée et son tarif ;
 * l'heure de chacun se déduit des précédents.
 */
function VisitPlan({ lines, start, services, handlers }: { lines: VisitLine[]; start: string; services: ServiceSettings[]; handlers: VisitPlanHandlers }) {
  const starts = chainVisitStarts(timeToMinutes(start), lines.map((line) => line.duration));
  const total = lines.reduce((sum, line) => sum + line.duration, 0);
  const end = minutesToTime(timeToMinutes(start) + total);
  return (
    <section aria-label="Déroulé de la visite">
      <p className="mb-3 text-sm text-animeo-muted">Un rendez-vous par animal, enchaînés dans cet ordre.</p>
      <ol className="grid gap-2">
        {lines.map((line, index) => (
          <VisitPlanRow
            key={line.animalId ?? `${line.animalName}-${index}`}
            line={line}
            index={index}
            count={lines.length}
            startLabel={minutesToTime(starts[index])}
            services={services}
            handlers={handlers}
          />
        ))}
      </ol>
      <p className="mt-3 text-sm font-medium text-animeo-dark" aria-live="polite">
        Durée totale : {formatDuration(total)} · fin à {end}
      </p>
    </section>
  );
}

function VisitPlanRow({ line, index, count, startLabel, services, handlers }: { line: VisitLine; index: number; count: number; startLabel: string; services: ServiceSettings[]; handlers: VisitPlanHandlers }) {
  const durations = useDurationOptions(services, line.duration);
  const name = line.animalName;
  return (
    <li className="grid gap-2 rounded-lg border border-animeo-border p-3">
      <div className="flex items-center gap-2">
        <span className="w-12 shrink-0 text-sm font-semibold tabular-nums text-animeo-dark">{startLabel}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-animeo-dark">{name}</span>
        <span className="flex shrink-0 gap-2">
          <IconButton label={`Monter ${name}`} tooltip="Monter" onClick={() => handlers.onMoveLine(index, -1)} disabled={index === 0} tooltipAlign="end">
            <ArrowUp aria-hidden="true" className="h-5 w-5" />
          </IconButton>
          <IconButton label={`Descendre ${name}`} tooltip="Descendre" onClick={() => handlers.onMoveLine(index, 1)} disabled={index === count - 1} tooltipAlign="end">
            <ArrowDown aria-hidden="true" className="h-5 w-5" />
          </IconButton>
        </span>
      </div>
      {/* Prestation sur toute la largeur sur téléphone ; durée et tarif dessous. */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_6rem] [&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-span-1">
        {services.length > 0 ? (
          <select
            aria-label={`Prestation pour ${name}`}
            value={line.serviceName}
            onChange={(event) => {
              const service = services.find((item) => item.name === event.target.value);
              if (service) handlers.onSelectLineService(index, service);
            }}
            className={inputClassName}
          >
            {services.map((service) => <option key={service.id} value={service.name}>{service.name}</option>)}
          </select>
        ) : (
          <input aria-label={`Prestation pour ${name}`} value={line.serviceName} onChange={(event) => handlers.onUpdateLine(index, { serviceName: event.target.value })} className={inputClassName} />
        )}
        <select aria-label={`Durée pour ${name}`} value={line.duration} onChange={(event) => handlers.onUpdateLine(index, { duration: Number(event.target.value) })} className={inputClassName}>
          {durations.map((duration) => <option key={duration} value={duration}>{formatDuration(duration)}</option>)}
        </select>
        <div className="relative">
          <input type="number" min="0" step="0.01" aria-label={`Tarif pour ${name}`} value={line.price} onChange={(event) => handlers.onUpdateLine(index, { price: Number(event.target.value) })} className={`${inputClassName} pr-7`} />
          <span aria-hidden="true" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sm font-black text-animeo-muted">€</span>
        </div>
      </div>
    </li>
  );
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest}`;
}

/* ------------------------------------------------------------------ 3 */

/** Icône, point de couleur et mot : la même façon de dire le lieu que l'accueil et l'agenda. */
const places: Array<{ value: AppointmentPlace; label: string; icon: typeof Building2; dot: string }> = [
  { value: "cabinet", label: "Cabinet", icon: Building2, dot: "bg-animeo" },
  { value: "home", label: "Domicile", icon: House, dot: "bg-animeo-home" },
  { value: "tour", label: "Tournée", icon: Route, dot: "bg-animeo-tour" },
];

export function AppointmentLocationSection({ draft, cabinetAddress, practiceMode, onSelectPlace, onUpdate }: {
  draft: AppointmentDraft;
  cabinetAddress: string;
  practiceMode: PracticeMode;
  onSelectPlace: (place: AppointmentPlace) => void;
  onUpdate: (change: Partial<AppointmentDraft>) => void;
}) {
  const [tourRuns, setTourRuns] = useState<TourRunOption[] | null>(null);
  const modules = useCurrentUser()?.modules ?? [];

  // La date interrogée, comparée pendant le rendu : changer de jour doit
  // effacer aussitôt la liste précédente, qui ne décrit plus ce jour-là.
  const [loadedDate, setLoadedDate] = useState<string | null>(null);
  if (draft.place === "tour" && loadedDate !== draft.date) {
    setLoadedDate(draft.date);
    setTourRuns(null);
  }

  // Tournées de la date choisie : rechargées quand la date change, puisque
  // c'est la date qui détermine quelles tournées existent.
  useEffect(() => {
    if (draft.place !== "tour" || !draft.date) return;
    let cancelled = false;
    listTourRunsForDateAction(draft.date)
      .then((runs) => { if (!cancelled) setTourRuns(runs); })
      .catch(() => { if (!cancelled) setTourRuns([]); });
    return () => { cancelled = true; };
  }, [draft.place, draft.date]);

  function applyAddress(result: GeocodedAddress) {
    onUpdate({ addressLine: streetLineOf(result), postalCode: result.postcode, city: result.city, latitude: result.latitude, longitude: result.longitude });
  }

  function updateAddressQuery(next: string) {
    // La position géocodée ne survit pas à une adresse retapée : elle ne
    // décrirait plus le texte affiché. Même règle que la réservation publique.
    onUpdate({ addressLine: next, latitude: undefined, longitude: undefined });
  }

  return (
    <ModalSection title="Où">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2" role="group" aria-label="Lieu du rendez-vous">
        {/* Sans cabinet, il n'y a pas de bouton « Cabinet » ; sans
            déplacements, pas de domicile ni de tournée. */}
        {/* « Tournée » n'existe qu'avec le module Tournées. */}
        {places.filter((place) => (place.value === "cabinet" ? hasCabinet(practiceMode) : visitsHomes(practiceMode)) && (place.value !== "tour" || hasModule(modules, "TOURS"))).map((place) => {
          const PlaceIcon = place.icon;
          const selected = draft.place === place.value;
          return (
            <button
              key={place.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelectPlace(place.value)}
              className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium text-animeo-dark transition sm:justify-start ${selected ? "border-animeo bg-animeo-soft ring-1 ring-animeo" : "border-animeo-border bg-animeo-surface hover:border-animeo-border-strong"}`}
            >
              <PlaceIcon aria-hidden="true" className={`h-4 w-4 shrink-0 max-sm:hidden ${selected ? "text-animeo" : "text-animeo-muted"}`} strokeWidth={1.75} />
              <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${place.dot}`} />
              {place.label}
            </button>
          );
        })}
      </div>

      {draft.place === "cabinet" ? (
        <p className="mt-3 flex items-start gap-2 text-sm text-animeo-muted">
          <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          {cabinetAddress || "L’adresse du cabinet n’est pas encore renseignée dans Paramètres › Mon cabinet."}
        </p>
      ) : (
        <div className="mt-4 grid gap-4">
          {draft.place === "tour" ? (
            <Field label="Tournée">
              {tourRuns === null ? (
                <p className="rounded-xl bg-animeo-bg px-3.5 py-3 text-sm text-animeo-muted">Recherche des tournées de ce jour…</p>
              ) : tourRuns.length === 0 ? (
                <p className="rounded-xl bg-animeo-warning-soft px-3.5 py-3 text-sm font-bold text-animeo-warning">
                  Aucune tournée n’est programmée ce jour-là. Le rendez-vous sera enregistré à domicile ; vous pourrez
                  l’ajouter à une tournée depuis l’écran Tournées.
                </p>
              ) : (
                <select
                  value={draft.tourRunId ?? ""}
                  onChange={(event) => onUpdate({ tourRunId: event.target.value || null })}
                  className={inputClassName}
                >
                  <option value="">Ne pas rattacher pour l’instant</option>
                  {tourRuns.map((run) => (
                    <option key={run.id} value={run.id}>{run.name} · {run.stopCount} arrêt{run.stopCount > 1 ? "s" : ""}</option>
                  ))}
                </select>
              )}
            </Field>
          ) : null}

          <Field label="Adresse du rendez-vous">
            <AddressAutocomplete
              value={draft.addressLine}
              onQueryChange={updateAddressQuery}
              onSelect={applyAddress}
              inputClassName={inputClassName}
              placeholder="12 rue Exemple"
              required
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Code postal">
              <input value={draft.postalCode} onChange={(event) => onUpdate({ postalCode: event.target.value })} className={inputClassName} inputMode="numeric" placeholder="76000" />
            </Field>
            <Field label="Ville">
              <input value={draft.city} onChange={(event) => onUpdate({ city: event.target.value })} className={inputClassName} placeholder="Rouen" />
            </Field>
          </div>

          <Field label="Complément d’adresse" hint="Bâtiment, étage, lieu-dit, code d’accès…">
            <input value={draft.addressExtra} onChange={(event) => onUpdate({ addressExtra: event.target.value })} className={inputClassName} />
          </Field>
        </div>
      )}
    </ModalSection>
  );
}

/* ------------------------------------------------------------------ 4 */

export function AppointmentOptionsSection({ draft, reminderSummary, onUpdate }: {
  draft: AppointmentDraft;
  /** Phrase décrivant le réglage de rappels réel du cabinet. */
  reminderSummary: string;
  onUpdate: (change: Partial<AppointmentDraft>) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <section className="pt-1">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls="appointment-options"
        className="flex min-h-14 w-full items-center gap-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-animeo-dark">Plus d’options</span>
          <span className="block text-sm text-animeo-muted">Statut, notes internes, rappels</span>
        </span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-animeo-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <div id="appointment-options" className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className={`overflow-hidden ${open ? "visible" : "invisible"}`}>
          <div className="grid gap-4 pb-1 pt-3">
            <Field label="Statut">
              <select
                value={draft.status}
                onChange={(event) => onUpdate({ status: event.target.value as AppointmentStatus })}
                className={inputClassName}
              >
                {Object.entries(appointmentStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>

            <Field label="Notes internes" hint="Visibles par vous seulement.">
              <textarea
                value={draft.notes}
                onChange={(event) => onUpdate({ notes: event.target.value })}
                className={textareaClassName}
                placeholder="Première consultation, animal anxieux…"
              />
            </Field>

            {/* Les rappels sont réglés pour tout le cabinet, pas rendez-vous
                par rendez-vous : afficher ici des cases à cocher donnerait
                l'illusion d'un réglage qui n'est stocké nulle part. */}
            <div className="rounded-lg bg-animeo-bg px-3.5 py-3">
              <p className="text-xs font-medium text-animeo-muted">Rappels</p>
              <p className="mt-1.5 text-sm text-animeo-dark">{reminderSummary}</p>
              <p className="mt-1 text-xs text-animeo-muted">Ce réglage s’applique à tous vos rendez-vous, depuis Paramètres › Disponibilités.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function splitFullName(fullName: string): [string, string] {
  const parts = fullName.trim().split(/\s+/);
  return [parts[0] ?? "", parts.slice(1).join(" ")];
}
