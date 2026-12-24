"use client";

import { CalendarClock, Check, CircleCheck, Clock, HandHeart, MessageSquare, MoveRight, Navigation, Pencil, Phone, UserRound } from "lucide-react";
import { ActionTile, ActionTiles, AppointmentPlace, AppointmentTimeBlock, CancelButton, InfoRow, useLastSession } from "@/components/appointments/appointment-card-parts";
import { appointmentLabels } from "@/components/appointments/appointment-labels";
import { directionsHref } from "@/components/appointments/appointment-sheet";
import { statusBadgeOf } from "@/components/appointments/appointment-status";
import { focusMoveTarget } from "@/components/appointments/appointment-when-section";
import { useAppointments } from "@/components/appointments/appointments-context";
import { RequestSlotChoices, hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { useAppointmentActions } from "@/components/appointments/use-appointment-actions";
import { useVisitMembers } from "@/components/appointments/visit-dialogs";
import { useMapLink } from "@/components/clients/use-map-link";
import { Button } from "@/components/ui/button";
import { CloseButton } from "@/components/ui/close-button";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import type { Appointment } from "@/data/appointments";
import { formatEuros } from "@/lib/format";
import { toTelHref } from "@/lib/phone";

type AppointmentSummaryProps = {
  appointment: Appointment;
  onEdit: () => void;
  onBack: () => void;
  /** Annuler le rendez-vous (ou refuser la demande) depuis la fiche. */
  onCancel: () => void;
};

/**
 * Fiche d'un rendez-vous de l'agenda, sur ordinateur, en lecture seule :
 * affichée avant le formulaire de modification (jamais directement dessus)
 * pour éviter de modifier une information par mégarde en atterrissant sur un
 * champ éditable. Dessin commun avec la gestion : appointment-card-parts.
 */
export function AppointmentSummary({ appointment, onEdit, onBack, onCancel }: AppointmentSummaryProps) {
  // Visite multi-animaux (chantier C6) : les autres animaux vus à la suite.
  const visitMembers = useVisitMembers(appointment);
  // Mêmes gestes que dans le centre de gestion, par le même hook : « terminer »
  // crée la consultation au dossier et propose un rappel, et le compte rendu
  // rouvre celui qui existe déjà. Deux implémentations d'un même geste
  // auraient fini par diverger.
  const { complete, completing, reminderDialog } = useAppointmentActions(onBack);
  const { acceptRequest } = useAppointments();
  const lastSession = useLastSession(appointment);
  const mapHref = useMapLink(appointment.mapHref);
  const badge = statusBadgeOf(appointment);
  const telHref = appointment.clientPhone ? toTelHref(appointment.clientPhone) : null;
  const choices = hasSlotOptions(appointment);
  const { status } = appointment;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 pb-4 pt-4 sm:px-6 sm:pt-5">
        <div className="flex items-center gap-3.5">
          <SpeciesAvatar species={appointment.animalSpecies} photo={appointment.animalPhoto} size={52} />
          <div className="min-w-0 flex-1">
            <h3 className="text-xl font-bold leading-tight text-animeo-dark [overflow-wrap:anywhere]">{appointment.animalName}</h3>
            <p className="mt-0.5 text-sm text-animeo-muted [overflow-wrap:anywhere]">{[appointment.animalSpecies, appointment.clientName].filter(Boolean).join(" · ")}</p>
          </div>
          <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${badge.chip}`}>{badge.label}</span>
          <CloseButton onClick={onBack} className="-mr-2" />
        </div>

        <AppointmentTimeBlock appointment={appointment} />
        {visitMembers.length > 1 ? (
          <p className="text-[13px] font-semibold text-animeo-dark">
            Visite {visitMembers.findIndex((member) => member.id === appointment.id) + 1}/{visitMembers.length} · avec{" "}
            {visitMembers.filter((member) => member.id !== appointment.id).map((member) => `${member.animalName} (${member.start})`).join(", ")}
          </p>
        ) : null}
        {/* Plusieurs horaires proposés (C8) : le professionnel en retient un. */}
        {choices ? <RequestSlotChoices appointment={appointment} onConfirmed={onBack} onLeave={onBack} /> : null}

        <ActionTiles>
          {telHref ? <ActionTile href={telHref} icon={<Phone aria-hidden="true" />} label={appointmentLabels.call} /> : null}
          {appointment.mode === "home" ? <ActionTile external href={directionsHref(appointment)} icon={<Navigation aria-hidden="true" />} label="Itinéraire" /> : null}
          {appointment.clientId ? <ActionTile href={`/dashboard/clients/${appointment.clientId}`} icon={<UserRound aria-hidden="true" />} label={appointmentLabels.clientRecord} /> : null}
        </ActionTiles>

        <AppointmentPlace appointment={appointment} mapHref={mapHref} />

        <dl className="divide-y divide-animeo-border-soft">
          <InfoRow icon={<HandHeart />} label="Prestation"><ServiceLine appointment={appointment} /></InfoRow>
          {lastSession ? <InfoRow icon={<Clock />} label="Dernière séance">{lastSession}</InfoRow> : null}
          {appointment.notes.trim() ? <InfoRow icon={<MessageSquare />} label="Notes">{appointment.notes.trim()}</InfoRow> : null}
        </dl>
        {status === "completed" && appointment.completedAutomatically ? (
          <p className="rounded-lg bg-animeo-bg px-3 py-2 text-xs font-medium text-animeo-muted">Réalisé automatiquement une fois l’heure passée.</p>
        ) : null}
      </div>

      <div className="grid shrink-0 gap-2 border-t border-animeo-border-soft bg-animeo-surface px-4 py-4 sm:px-6">
        {/* Demande à un seul horaire : elle se valide d'ici (lot 2). Plusieurs :
            le choix se fait plus haut, dans RequestSlotChoices. */}
        {status === "pending" && !choices ? (
          <Button type="button" onClick={async () => { if (await acceptRequest(appointment)) onBack(); }} icon={<Check aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.acceptRequest}</Button>
        ) : null}
        {status === "pending" ? (
          <Button type="button" variant="secondary" onClick={onEdit} icon={<CalendarClock aria-hidden="true" className="h-4 w-4" />}>{choices ? appointmentLabels.edit : appointmentLabels.proposeOtherTime}</Button>
        ) : null}
        {status === "confirmed" ? (
          <>
            <Button type="button" onClick={() => complete(appointment)} disabled={completing} icon={<CircleCheck aria-hidden="true" className="h-4 w-4" />}>{completing ? "Enregistrement…" : appointmentLabels.complete}</Button>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" onClick={() => { onEdit(); focusMoveTarget(); }} icon={<MoveRight aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.move}</Button>
              <Button type="button" variant="secondary" onClick={onEdit} icon={<Pencil aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.edit}</Button>
            </div>
          </>
        ) : null}
        {status === "completed" || status === "cancelled" ? <Button type="button" variant="secondary" onClick={onEdit}>{appointmentLabels.edit}</Button> : null}
        {status === "cancelled" ? null : (
          <CancelButton onClick={onCancel} label={status === "pending" ? appointmentLabels.declineRequest : status === "completed" ? appointmentLabels.noShow : appointmentLabels.cancel} />
        )}
      </div>

      {reminderDialog}
    </div>
  );
}

function ServiceLine({ appointment }: { appointment: Appointment }) {
  return <span className="flex justify-between gap-3"><span className="min-w-0">{appointment.serviceName}</span><span className="shrink-0 tabular-nums">{formatEuros(appointment.price)}</span></span>;
}
