"use client";

import { forwardRef } from "react";
import { Building2, CalendarClock, CalendarDays, Check, ChevronDown, ChevronRight, House, X } from "lucide-react";
import type { Appointment } from "@/data/appointments";
import { appointmentLabels } from "@/components/appointments/appointment-labels";
import { statusBadgeOf } from "@/components/appointments/appointment-status";
import { RequestExpiryBadge, hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { durationLabel, shortDayLabel, type DayGroup } from "@/components/appointments/manager-view";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import { deNom, formatEuros } from "@/lib/format";
import { minutesToTime, timeToMinutes } from "@/lib/booking-validation";

/**
 * Lignes de la fenêtre « Gestion des rendez-vous » (maquettes 1, 3, 4, 6).
 *
 * Les colonnes suivent la largeur de la liste, pas celle de l'écran
 * (requêtes de conteneur) : la même liste perd sa colonne « Lieu » quand la
 * fiche s'ouvre à côté, comme sur un écran plus étroit.
 */

export type RowAction = "confirm" | "reschedule" | "decline" | "agenda" | "choose";

function endOf(appointment: Appointment): string {
  return minutesToTime(timeToMinutes(appointment.start) + appointment.duration);
}

const placeLabel = (appointment: Appointment) => (appointment.mode === "cabinet" ? "Cabinet" : "Domicile");

function PlaceIcon({ appointment, className }: { appointment: Appointment; className: string }) {
  return appointment.mode === "cabinet" ? <Building2 aria-hidden="true" className={className} /> : <House aria-hidden="true" className={className} />;
}

// Pas de « display » ici : chaque bouton dit lui-même quand il est affiché
// (une classe inline-flex de base l'emporterait sur « hidden »).
const smallButton = "handheld:[&>svg]:shrink-0 min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-sm font-semibold transition enabled:active:scale-[0.97]";
const outlineButton = `${smallButton} border border-animeo-border-strong bg-animeo-surface text-animeo-dark hover:bg-animeo-soft`;
const primaryButton = `${smallButton} bg-animeo text-white hover:bg-animeo-hover`;
const dangerButton = `${smallButton} border border-animeo-danger-border bg-animeo-surface text-animeo-danger hover:bg-animeo-danger-soft`;

/** Bloc orange « À traiter » : les demandes en attente, en haut de l'onglet À venir. */
export function RequestsBlock({ requests, selectedId, expanded, onExpand, onSelect, onAction, rowRef }: {
  requests: Appointment[];
  selectedId: string | null;
  expanded: boolean;
  onExpand: () => void;
  onSelect: (appointment: Appointment) => void;
  onAction: (action: RowAction, appointment: Appointment) => void;
  rowRef: (id: string) => (element: HTMLElement | null) => void;
}) {
  if (requests.length === 0) {
    return (
      <p className="rounded-xl border border-animeo-positive/30 bg-animeo-positive-soft px-4 py-3 text-sm font-semibold text-animeo-positive">
        Toutes les demandes sont traitées.
      </p>
    );
  }
  const visible = expanded ? requests : requests.slice(0, 3);
  const hidden = requests.length - visible.length;
  return (
    <section aria-labelledby="manager-requests-title" data-testid="manager-requests" className="rounded-2xl border border-animeo-warning-border bg-animeo-warning-soft p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-1 pb-3">
        <h3 id="manager-requests-title" className="text-base font-extrabold text-animeo-dark">À traiter</h3>
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-animeo-accent px-1.5 text-xs font-extrabold text-animeo-dark" data-testid="manager-requests-count">{requests.length}</span>
        <span className="basis-full text-sm text-animeo-warning sm:basis-auto">{requests.length > 1 ? "demandes attendent votre réponse" : "demande attend votre réponse"}</span>
      </div>
      <ul className="grid gap-2">
        {visible.map((appointment) => (
          <RequestRow key={appointment.id} ref={rowRef(appointment.id)} appointment={appointment} selected={appointment.id === selectedId} onSelect={() => onSelect(appointment)} onAction={(action) => onAction(action, appointment)} />
        ))}
      </ul>
      {hidden > 0 ? (
        <button type="button" onClick={onExpand} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-bold text-animeo-warning hover:underline">
          <ChevronDown aria-hidden="true" className="h-4 w-4" />
          {hidden > 1 ? `Voir les ${hidden} autres demandes` : "Voir l’autre demande"}
        </button>
      ) : null}
    </section>
  );
}

const RequestRow = forwardRef<HTMLLIElement, {
  appointment: Appointment;
  selected: boolean;
  onSelect: () => void;
  onAction: (action: RowAction) => void;
}>(function RequestRow({ appointment, selected, onSelect, onAction }, ref) {
  const multi = hasSlotOptions(appointment);
  const who = deNom(appointment.animalName || appointment.clientName);
  const when = multi ? `${appointment.slotOptions?.length} horaires proposés` : `${shortDayLabel(appointment.date)}`;
  const hours = multi ? null : `${appointment.start} – ${endOf(appointment)}`;
  return (
    <li ref={ref} data-appointment-id={appointment.id} className={`@container rounded-xl bg-animeo-surface transition ${selected ? "ring-2 ring-animeo" : ""}`}>
      <div className="flex flex-col gap-3 p-3 @min-[40rem]:flex-row @min-[40rem]:items-center @min-[40rem]:gap-4">
        <button
          type="button"
          onClick={onSelect}
          aria-current={selected ? "true" : undefined}
          data-row-button
          aria-label={`${appointment.animalName}, ${appointment.clientName}, ${multi ? when : `${when} ${hours}`}, en attente`}
          className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none handheld:min-h-11 focus-visible:rounded-lg focus-visible:ring-2 focus-visible:ring-animeo-dark"
        >
          <SpeciesAvatar species={appointment.animalSpecies} photo={appointment.animalPhoto} size={40} />
          {/* Ordinateur : animal / client, date / heures, prestation / lieu en colonnes. */}
          <span className="hidden min-w-0 flex-[1.1] @min-[40rem]:block">
            <span className="block text-sm font-extrabold text-animeo-dark [overflow-wrap:anywhere]">{appointment.animalName}</span>
            <span className="block text-sm text-animeo-muted [overflow-wrap:anywhere]">{appointment.clientName}</span>
          </span>
          <span className="hidden min-w-0 flex-[1.1] @min-[40rem]:block">
            <span className="block text-sm font-bold text-animeo-dark">{when}</span>
            {multi ? <RequestExpiryBadge appointment={appointment} className="mt-0.5 inline-block whitespace-normal!" /> : <span className="block text-sm tabular-nums text-animeo-muted">{hours}</span>}
          </span>
          <span className="hidden min-w-0 flex-[1.1] @min-[64rem]:block">
            <span className="block truncate text-sm font-bold text-animeo-dark">{appointment.serviceName}</span>
            <span className="block truncate text-sm text-animeo-muted">{placeLabel(appointment)} · {durationLabel(appointment.duration)}</span>
          </span>
          {/* Téléphone : « animal · client » sur une ligne, la date dessous (après les colonnes : le texte visible d'abord dans le code). */}
          <span className="min-w-0 flex-1 @min-[40rem]:hidden">
            <span className="block truncate text-sm font-extrabold text-animeo-dark">{appointment.animalName} · {appointment.clientName}</span>
            <span className="block truncate text-sm text-animeo-muted handheld:whitespace-normal">{multi ? when : `${when} · ${hours}`}</span>
          </span>
          <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted @min-[40rem]:hidden" />
        </button>
        {multi ? <RequestExpiryBadge appointment={appointment} className="self-start @min-[40rem]:hidden" /> : null}

        <div className="grid grid-cols-2 gap-2 @min-[40rem]:flex @min-[40rem]:shrink-0">
          {multi ? (
            <button type="button" className={`${primaryButton} inline-flex max-[359px]:px-2 max-[359px]:[&>svg]:hidden @min-[40rem]:min-w-40`} onClick={() => onAction("choose")} aria-label={`${appointmentLabels.chooseTime} : demande ${who}`}>
              <CalendarClock aria-hidden="true" className="h-4 w-4" />
              {appointmentLabels.chooseTime}
            </button>
          ) : (
            <button type="button" className={`${primaryButton} inline-flex @min-[40rem]:min-w-40`} onClick={() => onAction("confirm")} aria-label={`${appointmentLabels.acceptRequest} ${who}`}>
              <Check aria-hidden="true" className="h-4 w-4" />
              {appointmentLabels.acceptShort}
            </button>
          )}
          {/* Proposer un autre horaire : seulement quand la liste a la place ; sinon dans la fiche. */}
          <button type="button" className={`${outlineButton} hidden @min-[64rem]:inline-flex`} onClick={() => onAction("reschedule")} aria-label={`${appointmentLabels.proposeOtherTime} : demande ${who}`}>
            <CalendarClock aria-hidden="true" className="h-4 w-4" />
            {appointmentLabels.proposeOtherTime}
          </button>
          {/* Refuser : téléphone et liste large ; entre les deux, dans la fiche. */}
          <button type="button" className={`${dangerButton} inline-flex @min-[40rem]:hidden @min-[64rem]:inline-flex`} onClick={() => onAction("decline")} aria-label={`${appointmentLabels.declineRequest} ${who}`}>
            <X aria-hidden="true" className="h-4 w-4" />
            {appointmentLabels.declineShort}
          </button>
          <button type="button" className={`${outlineButton} hidden @min-[40rem]:inline-flex`} onClick={() => onAction("agenda")} aria-label={`${appointmentLabels.showOnAgenda} : demande ${who}`}>
            <CalendarDays aria-hidden="true" className="h-4 w-4" />
            {appointmentLabels.agendaShort}
          </button>
        </div>
      </div>
    </li>
  );
});

/** La liste groupée par jour, sous le bloc (ou seule dans l'historique). */
export function DayGroups({ groups, limit, selectedId, onSelect, onAgenda, rowRef }: {
  groups: DayGroup[];
  /** Nombre de lignes à dessiner : la première image n'attend pas toute la liste. */
  limit: number;
  selectedId: string | null;
  onSelect: (appointment: Appointment) => void;
  onAgenda: (appointment: Appointment) => void;
  rowRef: (id: string) => (element: HTMLElement | null) => void;
}) {
  const shown: DayGroup[] = [];
  let left = limit;
  for (const group of groups) {
    if (left <= 0) break;
    shown.push(group.appointments.length > left ? { ...group, appointments: group.appointments.slice(0, left) } : group);
    left -= group.appointments.length;
  }
  return (
    <div className="@container grid gap-5">
      {shown.map((group) => (
        <section key={group.dateId} aria-label={group.label}>
          <h3 className="border-b border-animeo-border-soft px-1 pb-2 text-sm font-extrabold text-animeo-dark">{group.label}</h3>
          <ul>
            {group.appointments.map((appointment) => (
              <ListRow key={appointment.id} ref={rowRef(appointment.id)} appointment={appointment} selected={appointment.id === selectedId} onSelect={() => onSelect(appointment)} onAgenda={() => onAgenda(appointment)} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const ListRow = forwardRef<HTMLLIElement, {
  appointment: Appointment;
  selected: boolean;
  onSelect: () => void;
  onAgenda: () => void;
}>(function ListRow({ appointment, selected, onSelect, onAgenda }, ref) {
  const tone = statusBadgeOf(appointment);
  const cancelled = appointment.status === "cancelled";
  const end = endOf(appointment);
  return (
    <li ref={ref} data-appointment-id={appointment.id} className={`flex items-center gap-3 border-b border-animeo-border-soft transition ${selected ? "bg-animeo-soft ring-2 ring-inset ring-animeo" : "hover:bg-animeo-bg"}`}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        data-row-button
        aria-label={`${appointment.animalName}, ${appointment.clientName}, ${shortDayLabel(appointment.date)} ${appointment.start} – ${end}, ${tone.label.toLocaleLowerCase("fr-FR")}`}
        className="grid min-h-14 min-w-0 flex-1 grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-3 px-1 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-animeo-dark @min-[40rem]:grid-cols-[7.5rem_minmax(0,1.3fr)_minmax(0,1.2fr)_6.5rem] @min-[56rem]:grid-cols-[7.5rem_minmax(0,1.3fr)_minmax(0,1.2fr)_8rem_6.5rem]"
      >
        <span className={`text-sm font-extrabold tabular-nums text-animeo-dark ${cancelled ? "line-through decoration-animeo-muted" : ""}`}>
          {appointment.start}
          <span className="hidden @min-[40rem]:inline"> – {end}</span>
        </span>
        <span className="hidden min-w-0 items-center gap-3 @min-[40rem]:flex">
          <SpeciesAvatar species={appointment.animalSpecies} photo={appointment.animalPhoto} size={38} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-extrabold text-animeo-dark">{appointment.animalName}</span>
            <span className="block truncate text-sm text-animeo-muted">{appointment.clientName}</span>
          </span>
        </span>
        <span className="hidden min-w-0 @min-[40rem]:block">
          <span className="block truncate text-sm font-bold text-animeo-dark">{appointment.serviceName}</span>
          <span className="block truncate text-sm text-animeo-muted">{durationLabel(appointment.duration)} · {formatEuros(appointment.price)}</span>
        </span>
        <span className="hidden items-center gap-1.5 text-sm text-animeo-muted @min-[56rem]:flex">
          <PlaceIcon appointment={appointment} className="h-4 w-4 shrink-0" />
          {placeLabel(appointment)}
        </span>
        {/* Téléphone : « animal · client », puis « prestation · lieu » (les colonnes masquées ne prennent pas de case). */}
        <span className="min-w-0 @min-[40rem]:hidden">
          <span className="block truncate text-sm font-extrabold text-animeo-dark">{appointment.animalName} · {appointment.clientName}</span>
          <span className="block truncate text-sm text-animeo-muted">{appointment.serviceName} · {placeLabel(appointment)}</span>
        </span>
        <span className="flex items-center justify-end gap-2">
          <span className={`hidden items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-extrabold @min-[40rem]:inline-flex ${tone.chip}`}>
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
            {tone.label}
          </span>
          <ChevronRight aria-hidden="true" className="h-4 w-4 text-animeo-muted @min-[40rem]:hidden" />
        </span>
      </button>
      <button type="button" onClick={onAgenda} className={`${outlineButton} mr-1 hidden @min-[40rem]:inline-flex`} aria-label={`${appointmentLabels.showOnAgenda} : rendez-vous ${deNom(appointment.animalName)} à ${appointment.start}`}>
        <CalendarDays aria-hidden="true" className="h-4 w-4" />
        {appointmentLabels.agendaShort}
      </button>
    </li>
  );
});
