"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { CalendarClock, Check, ChevronRight, CircleCheck, MapPinned, MoveRight, Navigation, Phone, SquarePen, UserRound, X } from "lucide-react";
import { useMapLink } from "@/components/clients/use-map-link";
import { appointmentLabels } from "@/components/appointments/appointment-labels";
import { statusBadgeOf } from "@/components/appointments/appointment-status";
import { focusMoveTarget } from "@/components/appointments/appointment-when-section";
import { useAppointments } from "@/components/appointments/appointments-context";
import { RequestSlotChoices, hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { useAppointmentActions } from "@/components/appointments/use-appointment-actions";
import { useVisitMembers } from "@/components/appointments/visit-dialogs";
import { Button } from "@/components/ui/button";
import type { Appointment } from "@/data/appointments";
import { lastSessionDateAction } from "@/lib/appointments-actions";
import { capitalizeFirst } from "@/lib/format";
import { toTelHref } from "@/lib/phone";

const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const sessionFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const priceFormat = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });

function endOf(appointment: Appointment): string {
  const [hours, minutes] = appointment.start.split(":").map(Number);
  const end = hours * 60 + minutes + appointment.duration;
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

/** Itinéraire vers l'adresse du rendez-vous, dans l'application de cartes du téléphone. */
export function directionsHref(appointment: Pick<Appointment, "location">): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(appointment.location)}`;
}

/**
 * Fiche d'un rendez-vous au doigt (lot 2, maquette validée) : trois grands
 * boutons — appeler, y aller, modifier — puis l'essentiel, puis les gestes
 * plus rares. Au cabinet, « Fiche client » prend la place de l'itinéraire.
 * Mêmes actions que la fiche de l'ordinateur (AppointmentSummary).
 */
export function AppointmentSheet({ appointment, expanded, onToggle, onEdit, onBack, onCancel }: {
  appointment: Appointment;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onBack: () => void;
  onCancel: () => void;
}) {
  const { complete, completing, reminderDialog } = useAppointmentActions(onBack);
  const { acceptRequest } = useAppointments();
  const visitMembers = useVisitMembers(appointment);
  const [lastSession, setLastSession] = useState<string | null>(null);
  const animalId = appointment.animalId;
  useEffect(() => {
    if (!animalId) return;
    let live = true;
    // Un confort : sans réponse (hors ligne…), la ligne n'apparaît pas.
    lastSessionDateAction(animalId, appointment.date).then((date) => { if (live) setLastSession(date); }, () => {});
    return () => { live = false; };
  }, [animalId, appointment.date]);

  const home = appointment.mode === "home";
  const pending = appointment.status === "pending";
  const confirmed = appointment.status === "confirmed";
  const choices = hasSlotOptions(appointment);
  const badge = statusBadgeOf(appointment);
  const mapHref = useMapLink(appointment.mapHref);
  const telHref = appointment.clientPhone ? toTelHref(appointment.clientPhone) : null;
  const clientHref = appointment.clientId ? `/dashboard/clients/${appointment.clientId}${appointment.animalId ? `?animal=${appointment.animalId}` : ""}` : null;
  const others = visitMembers.filter((member) => member.id !== appointment.id);

  return (
    <>
      <div data-sheet-grip className="shrink-0 touch-none px-5">
        <button type="button" onClick={onToggle} aria-label={expanded ? "Fermer la fiche" : "Afficher toute la fiche ou la fermer"} className="mx-auto -mb-2 flex h-11 w-24 items-start justify-center pt-2.5">
          <span aria-hidden="true" className="h-1.5 w-11 rounded-full bg-animeo-border-strong" />
        </button>
        <h2 className="text-[22px] font-semibold leading-tight tracking-tight text-animeo-dark [overflow-wrap:anywhere]">
          {appointment.animalName}{appointment.animalSpecies ? ` · ${appointment.animalSpecies.toLocaleLowerCase("fr-FR")}` : ""}
        </h2>
        <p className="mt-1 text-[15px] tabular-nums text-animeo-muted">
          {choices ? `${appointment.slotOptions?.length} horaires proposés` : `${capitalizeFirst(dayFormat.format(new Date(`${appointment.date}T12:00:00`)))}, ${appointment.start} à ${endOf(appointment)}`}
        </p>
        {confirmed ? null : <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${badge.chip}`}>{badge.label}</span>}
        <div className="mt-4 grid auto-cols-fr grid-flow-col gap-2 pb-4">
          {telHref ? <BigAction href={telHref} icon={<Phone aria-hidden="true" className="h-[22px] w-[22px]" strokeWidth={1.75} />} label={appointmentLabels.call} /> : null}
          {home ? (
            <BigAction primary external href={directionsHref(appointment)} icon={<Navigation aria-hidden="true" className="h-[22px] w-[22px]" strokeWidth={1.75} />} label="Itinéraire" />
          ) : clientHref ? (
            <BigAction primary href={clientHref} icon={<UserRound aria-hidden="true" className="h-[22px] w-[22px]" strokeWidth={1.75} />} label={appointmentLabels.clientRecord} />
          ) : null}
          {pending ? null : <BigAction onClick={onEdit} icon={<SquarePen aria-hidden="true" className="h-[22px] w-[22px]" strokeWidth={1.75} />} label={appointmentLabels.edit} />}
        </div>
      </div>

      <div data-sheet-body className={`min-h-0 flex-1 px-5 ${expanded ? "overflow-y-auto overscroll-contain" : "touch-none overflow-hidden"}`} style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        {choices ? <div className="border-t border-animeo-border-soft pt-3"><RequestSlotChoices appointment={appointment} onConfirmed={onBack} /></div> : null}
        {pending && !choices ? (
          <Button type="button" onClick={async () => { if (await acceptRequest(appointment)) onBack(); }} icon={<Check aria-hidden="true" className="h-5 w-5" />} className="mb-4 min-h-12 w-full">{appointmentLabels.acceptRequest}</Button>
        ) : null}

        <dl className="border-t border-animeo-border-soft">
          <Row label="Client">
            {clientHref ? <Link href={clientHref} aria-label={`Fiche client de ${appointment.clientName}`} className="-my-3 inline-flex min-h-11 items-center gap-1">{appointment.clientName}<ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted" /></Link> : appointment.clientName}
          </Row>
          <Row label="Lieu">{home ? `À domicile, ${appointment.location}` : "Au cabinet"}</Row>
          {mapHref ? <Row label="Carte clients"><Link href={mapHref} className="-my-3 inline-flex min-h-11 items-center gap-1.5"><MapPinned aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted" />{appointmentLabels.showOnMap}<ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted" /></Link></Row> : null}
          {others.length > 0 ? <Row label="Même visite">{others.map((member) => `${member.animalName} (${member.start})`).join(", ")}</Row> : null}
          <Row label="Prestation">{appointment.serviceName}, {priceFormat.format(appointment.price)}</Row>
          {lastSession ? <Row label="Dernière séance">{sessionFormat.format(new Date(`${lastSession}T12:00:00`))}</Row> : null}
          {appointment.notes.trim() ? <Row label="Notes" long>{appointment.notes.trim()}</Row> : null}
        </dl>
        {appointment.status === "completed" && appointment.completedAutomatically ? (
          <p className="border-t border-animeo-border-soft py-3 text-sm text-animeo-muted">Réalisé automatiquement une fois l’heure passée.</p>
        ) : null}

        <div className="border-t border-animeo-border-soft">
          {confirmed ? (
            <>
              <Action onClick={() => complete(appointment)} disabled={completing} icon={<CircleCheck aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />}>{appointmentLabels.complete}</Action>
              <Action onClick={() => { onEdit(); focusMoveTarget(); }} icon={<MoveRight aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />}>{appointmentLabels.move}</Action>
            </>
          ) : null}
          {pending ? <Action onClick={onEdit} icon={<CalendarClock aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />}>{appointmentLabels.proposeOtherTime}</Action> : null}
          {appointment.status === "cancelled" ? null : (
            <Action danger onClick={onCancel} icon={<X aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />}>
              {pending ? appointmentLabels.declineRequest : confirmed ? appointmentLabels.cancel : appointmentLabels.noShow}
            </Action>
          )}
        </div>
      </div>
      {reminderDialog}
    </>
  );
}

function BigAction({ label, icon, primary = false, external = false, href, onClick }: { label: string; icon: ReactNode; primary?: boolean; external?: boolean; href?: string; onClick?: () => void }) {
  const className = `flex min-h-16 flex-col items-center justify-center gap-1 rounded-[20px] px-1 text-[13px] font-semibold transition active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark ${primary ? "bg-animeo text-white" : "bg-[var(--theme-sidebar-active-bg)] text-[var(--theme-sidebar-active-text)]"}`;
  if (!href) return <button type="button" onClick={onClick} className={className}>{icon}{label}</button>;
  if (href.startsWith("/")) return <Link href={href} className={className}>{icon}{label}</Link>;
  return <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={className}>{icon}{label}</a>;
}

function Row({ label, long = false, children }: { label: string; long?: boolean; children: ReactNode }) {
  return (
    <div className={`border-b border-animeo-border-soft py-3 text-[15px] last:border-b-0 ${long ? "" : "flex justify-between gap-4"}`}>
      <dt className="shrink-0 text-animeo-muted">{label}</dt>
      <dd className={`min-w-0 text-animeo-dark [overflow-wrap:anywhere] ${long ? "mt-1 whitespace-pre-line" : "text-right"}`}>{children}</dd>
    </div>
  );
}

function Action({ icon, danger = false, disabled = false, onClick, children }: { icon: ReactNode; danger?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`flex min-h-12 w-full items-center gap-3 border-b border-animeo-border-soft text-left text-[15px] font-medium last:border-b-0 disabled:opacity-60 ${danger ? "text-animeo-danger" : "text-animeo-dark"}`}>
      {icon}{children}
    </button>
  );
}
