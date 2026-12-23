"use client";

import { focusMoveTarget } from "@/components/appointments/appointment-when-section";
import { RequestSlotChoices, hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { RequestClientMatchNotice } from "@/components/appointments/request-client-match";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Building2, CalendarClock, CalendarDays, Check, CheckCircle, ChevronLeft, Clock, Copy, HandHeart, House, MapPinned, Navigation, PawPrint, Pencil, Phone, RotateCcw, User, X, XCircle } from "lucide-react";
import type { AppointmentAction } from "@/components/appointments/appointment-actions-menu";
import type { Appointment } from "@/data/appointments";
import { appointmentLabels } from "@/components/appointments/appointment-labels";
import { statusBadgeOf } from "@/components/appointments/appointment-status";
import { durationLabel } from "@/components/appointments/manager-view";
import { capitalizeFirst, formatEuros } from "@/lib/format";
import { useAppointmentActions } from "@/components/appointments/use-appointment-actions";
import { useMapLink } from "@/components/clients/use-map-link";
import { Button } from "@/components/ui/button";
import { ActionMenuButton } from "@/components/ui/action-menu";
import { CloseButton } from "@/components/ui/close-button";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import { toTelHref } from "@/lib/phone";
import { minutesToTime, timeToMinutes } from "@/lib/booking-validation";

export type DetailsAction = AppointmentAction | "agenda" | "openMap";

const linkClassName = "inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-animeo-border-strong bg-animeo-surface px-3.5 text-sm font-semibold text-animeo-dark transition hover:bg-animeo-soft";

/**
 * Fiche du rendez-vous sélectionné (maquettes 3 et 8) : à droite de la liste
 * sur grand écran, à sa place en dessous de 1100 px.
 *
 * Rien n'y est modifiable : « Modifier » ouvre le formulaire complet, pour
 * qu'un champ ne puisse pas changer par mégarde pendant qu'on lit. Les
 * actions restent en bas, toujours en vue.
 */
export function AppointmentDetailsPanel({ appointment, onClose, onAction, actions }: {
  appointment: Appointment;
  /** Croix (grand écran) ou « Retour à la liste » (en dessous de 1100 px). */
  onClose: () => void;
  onAction: (action: DetailsAction) => void;
  /**
   * Gestes de fin de consultation, fournis par la fenêtre : une seconde
   * instance afficherait une seconde proposition de rappel.
   */
  actions: ReturnType<typeof useAppointmentActions>;
}) {
  const tone = statusBadgeOf(appointment);
  const end = minutesToTime(timeToMinutes(appointment.start) + appointment.duration);
  const PlaceIcon = appointment.mode === "cabinet" ? Building2 : House;
  const multi = hasSlotOptions(appointment);
  const telHref = appointment.clientPhone ? toTelHref(appointment.clientPhone) : null;
  const { complete, completing } = actions;
  const mapHref = useMapLink(appointment.mapHref);
  const articleRef = useRef<HTMLElement>(null);

  // La fiche reçoit le focus à son ouverture : sous 1100 px, la ligne cliquée
  // disparaît derrière elle, et Échap doit fermer la fiche, pas la fenêtre.
  useEffect(() => { articleRef.current?.focus({ preventScroll: true }); }, []);

  const menuItems = [
    { label: appointmentLabels.duplicate, icon: <Copy aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => onAction("duplicate") },
    ...(appointment.status === "completed"
      ? [{ label: appointmentLabels.noShow, icon: <XCircle aria-hidden="true" className="h-4 w-4 shrink-0" />, destructive: true, onSelect: () => onAction("absent") }]
      : []),
  ];

  return (
    <article ref={articleRef} tabIndex={-1} aria-label={`Fiche du rendez-vous : ${appointment.animalName}`} className="flex h-full min-h-0 flex-col outline-none">
      <header className="flex shrink-0 items-center gap-2 border-b border-animeo-border-soft px-4 py-3 min-[1100px]:border-b-0 min-[1100px]:px-6 min-[1100px]:pb-0 min-[1100px]:pt-5">
        <button type="button" onClick={onClose} className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-sm font-semibold text-animeo-dark outline-none hover:underline focus-visible:ring-2 focus-visible:ring-animeo min-[1100px]:hidden md:handheld:hidden">
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          Retour à la liste
        </button>
        <span className="ml-auto flex flex-wrap items-center gap-2 min-[1100px]:ml-0 min-[1100px]:mr-auto md:handheld:ml-0 md:handheld:mr-auto">
          <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-extrabold ${tone.chip}`}>
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
            {tone.label}
          </span>
        </span>
        <ActionMenuButton label={`Plus d’actions : ${appointment.animalName}`} sheetTitle={`${appointment.animalName} · ${appointment.start}`} items={menuItems} />
        <CloseButton onClick={onClose} className="max-[1099px]:hidden md:handheld:inline-flex!" />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 min-[1100px]:px-6">
        <div className="flex items-center gap-4">
          <SpeciesAvatar species={appointment.animalSpecies} photo={appointment.animalPhoto} size={56} />
          <div className="min-w-0">
            <h3 className="text-xl font-extrabold text-animeo-dark [overflow-wrap:anywhere]">{appointment.animalName}</h3>
            <p className="text-sm text-animeo-muted [overflow-wrap:anywhere]">{[appointment.animalSpecies, appointment.clientName].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        <RequestClientMatchNotice appointment={appointment} />

        {multi ? <div className="mt-4"><RequestSlotChoices appointment={appointment} /></div> : null}

        <dl className="mt-5 grid gap-4 text-sm">
          {multi ? null : (
            <DetailRow icon={<Clock aria-hidden="true" className="h-5 w-5" />} label="Date et heure">
              <span className="block font-bold text-animeo-dark">{capitalizeFirst(formatLongDate(appointment.date))}</span>
              <span className="block tabular-nums text-animeo-muted">{appointment.start} – {end}</span>
            </DetailRow>
          )}
          <DetailRow icon={<HandHeart aria-hidden="true" className="h-5 w-5" />} label="Prestation">
            <span className="block font-bold text-animeo-dark">{appointment.serviceName}</span>
            <span className="block text-animeo-muted">{durationLabel(appointment.duration)} · {formatEuros(appointment.price)}</span>
          </DetailRow>
          <DetailRow icon={<PlaceIcon aria-hidden="true" className="h-5 w-5" />} label="Lieu">
            <span className="block font-bold text-animeo-dark">{appointment.mode === "cabinet" ? "Au cabinet" : "À domicile"}</span>
            {appointment.location ? <span className="block text-animeo-muted [overflow-wrap:anywhere]">{appointment.location}</span> : null}
          </DetailRow>
        </dl>

        {appointment.notes.trim() ? (
          <div className="mt-5 rounded-xl bg-animeo-bg p-4">
            <p className="text-xs font-semibold text-animeo-muted">Message du client</p>
            <p className="mt-1 whitespace-pre-line text-sm text-animeo-dark">{appointment.notes}</p>
          </div>
        ) : null}

        {appointment.status === "completed" && appointment.completedAutomatically ? (
          <p className="mt-4 rounded-xl bg-animeo-bg px-3 py-2 text-xs font-bold text-animeo-muted">Réalisé automatiquement une fois l’heure passée.</p>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className={linkClassName} onClick={() => onAction("agenda")}>
            <CalendarDays aria-hidden="true" className="h-4 w-4" />
            {appointmentLabels.showOnAgenda}
          </button>
          {telHref ? (
            <a href={telHref} className={linkClassName} aria-label={`${appointmentLabels.call} ${appointment.clientName} (${appointment.clientPhone})`}>
              <Phone aria-hidden="true" className="h-4 w-4" />
              {appointmentLabels.call}
            </a>
          ) : null}
          {appointment.clientId ? (
            <Link href={`/dashboard/clients/${appointment.clientId}`} className={linkClassName} onClick={(event) => { event.preventDefault(); onAction("openClient"); }}>
              <User aria-hidden="true" className="h-4 w-4" />
              {appointmentLabels.clientRecord}
            </Link>
          ) : null}
          {appointment.clientId && appointment.animalId ? (
            <Link href={`/dashboard/clients/${appointment.clientId}?animal=${appointment.animalId}`} className={linkClassName} onClick={(event) => { event.preventDefault(); onAction("openAnimal"); }}>
              <PawPrint aria-hidden="true" className="h-4 w-4" />
              {appointmentLabels.animalRecord}
            </Link>
          ) : null}
          {/* Itinéraire : gardé (décision du 2026-12-16), à domicile seulement. */}
          {appointment.mode === "home" && appointment.location ? (
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(appointment.location)}`} target="_blank" rel="noopener noreferrer" className={linkClassName}>
              <Navigation aria-hidden="true" className="h-4 w-4" />
              Itinéraire
            </a>
          ) : null}
          {mapHref ? (
            <Link href={mapHref} className={linkClassName} onClick={(event) => { event.preventDefault(); onAction("openMap"); }}>
              <MapPinned aria-hidden="true" className="h-4 w-4" />
              {appointmentLabels.showOnMap}
            </Link>
          ) : null}
        </div>
      </div>

      <footer className="grid shrink-0 gap-2 border-t border-animeo-border-soft px-4 py-3 min-[1100px]:px-6" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
        {appointment.status === "pending" ? (
          <>
            {/* Plusieurs horaires : on en retient un plus haut, pas d'« Accepter » qui ne dirait pas lequel. */}
            {multi ? null : (
              <Button type="button" onClick={() => onAction("confirm")} icon={<Check aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.acceptRequest}</Button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" onClick={() => onAction("reschedule")} icon={<CalendarClock aria-hidden="true" className="h-4 w-4" />} className="px-2 handheld:[&_svg]:shrink-0">{appointmentLabels.proposeOtherTime}</Button>
              <Button type="button" variant="secondary" onClick={() => onAction("decline")} icon={<X aria-hidden="true" className="h-4 w-4" />} className="border-animeo-danger-border px-2 handheld:[&_svg]:shrink-0 text-animeo-danger hover:bg-animeo-danger-soft">{appointmentLabels.declineRequest}</Button>
            </div>
          </>
        ) : null}

        {appointment.status === "confirmed" ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" onClick={() => { onAction("edit"); focusMoveTarget(); }} icon={<CalendarClock aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.move}</Button>
              <Button type="button" variant="secondary" onClick={() => onAction("edit")} icon={<Pencil aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.edit}</Button>
            </div>
            <Button type="button" variant="secondary" onClick={() => complete(appointment)} disabled={completing} icon={<CheckCircle aria-hidden="true" className="h-4 w-4" />}>
              {completing ? "Enregistrement…" : appointmentLabels.complete}
            </Button>
            <Button type="button" variant="secondary" onClick={() => onAction("cancel")} icon={<X aria-hidden="true" className="h-4 w-4" />} className="border-animeo-danger-border text-animeo-danger hover:bg-animeo-danger-soft">{appointmentLabels.cancel}</Button>
          </>
        ) : null}

        {appointment.status === "completed" || appointment.status === "cancelled" ? (
          <Button type="button" variant="secondary" onClick={() => onAction("duplicate")} icon={<RotateCcw aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.resume}</Button>
        ) : null}
      </footer>
    </article>
  );
}

function DetailRow({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span aria-hidden="true" className="mt-0.5 shrink-0 text-animeo-muted">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="sr-only">{label}</dt>
        <dd className="min-w-0">{children}</dd>
      </div>
    </div>
  );
}

function formatLongDate(dateId: string): string {
  const [year, month, day] = dateId.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(year, month - 1, day, 12));
}
