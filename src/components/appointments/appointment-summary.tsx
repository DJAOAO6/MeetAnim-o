"use client";

import { focusMoveTarget } from "@/components/appointments/appointment-when-section";
import { RequestSlotChoices, hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { useVisitMembers } from "@/components/appointments/visit-dialogs";
import { useAppointmentActions } from "@/components/appointments/use-appointment-actions";
import { useAppointments } from "@/components/appointments/appointments-context";
import { Button } from "@/components/ui/button";
import { CloseButton } from "@/components/ui/close-button";
import { Icon } from "@/components/ui/icon";
import { appointmentLabels } from "@/components/appointments/appointment-labels";
import { statusBadgeOf } from "@/components/appointments/appointment-status";
import type { Appointment } from "@/data/appointments";
import { toTelHref } from "@/lib/phone";
import { useMapLink } from "@/components/clients/use-map-link";
import { ArrowLeft, Check, MapPinned } from "lucide-react";

type AppointmentSummaryProps = {
  appointment: Appointment;
  onEdit: () => void;
  onBack: () => void;
  // Fournir un libellé affiche un lien "← {backLabel}" au-dessus de la
  // fiche (retour à une liste, ex. GlobalAppointmentsManager) plutôt qu'un
  // bouton "×" isolé (fermeture d'une popover flottante sans liste, ex.
  // AgendaEventPopover) — même distinction que AppointmentForm.
  backLabel?: string;
  /** Annuler le rendez-vous (ou refuser la demande) depuis la fiche. */
  onCancel?: () => void;
};

/**
 * Fiche récapitulative en lecture seule d'un rendez-vous, affichée avant le
 * formulaire de modification (jamais directement dessus) pour éviter de
 * modifier une information par mégarde en atterrissant sur un champ éditable.
 */
export function AppointmentSummary({ appointment, onEdit, onBack, backLabel, onCancel }: AppointmentSummaryProps) {
  const isHomeVisit = appointment.mode === "home";
  // Visite multi-animaux (chantier C6) : les autres animaux vus à la suite.
  const visitMembers = useVisitMembers(appointment);
  // Mêmes gestes que dans le centre de gestion, par le même hook : « terminer »
  // crée la consultation au dossier et propose un rappel, et le compte rendu
  // rouvre celui qui existe déjà. Deux implémentations d'un même geste
  // auraient fini par diverger.
  const { complete, completing, reminderDialog } = useAppointmentActions(onBack);
  const { acceptRequest } = useAppointments();
  // Demande à un seul horaire : elle se valide d'ici, sans repasser par la
  // liste des demandes (lot 2, demande de Loïc : avant, seul « Refuser »
  // figurait sur un créneau en attente). Plusieurs horaires : le choix se
  // fait plus haut, dans RequestSlotChoices.
  const acceptable = appointment.status === "pending" && !hasSlotOptions(appointment);
  const badge = statusBadgeOf(appointment);
  const mapHref = useMapLink(appointment.mapHref);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-animeo-border bg-white p-4 sm:p-5">
        <div className="min-w-0">
          {backLabel ? (
            <Button type="button" variant="secondary" onClick={onBack} icon={<ArrowLeft aria-hidden="true" className="h-4 w-4" />} className="mb-3">{backLabel}</Button>
          ) : null}
          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${badge.chip}`}>
            {badge.label}
          </span>
          <h3 className="mt-2 truncate text-lg font-semibold text-animeo-dark">
            {appointment.animalName}{appointment.animalSpecies ? ` · ${appointment.animalSpecies}` : ""}
          </h3>
          <p className="truncate text-sm text-animeo-muted">{appointment.clientName}</p>
          <p className="mt-2 text-sm font-semibold text-animeo-dark first-letter:uppercase">
            {formatFullDate(appointment.date)} · {appointment.start} · {appointment.duration} min
          </p>
          {visitMembers.length > 1 ? (
            <p className="mt-1.5 text-xs font-bold text-animeo-dark">
              Visite {visitMembers.findIndex((member) => member.id === appointment.id) + 1}/{visitMembers.length} · avec{" "}
              {visitMembers.filter((member) => member.id !== appointment.id).map((member) => `${member.animalName} (${member.start})`).join(", ")}
            </p>
          ) : null}
        </div>
        {!backLabel ? (
          <CloseButton onClick={onBack} />
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-3 sm:px-5">
        {/* Plusieurs horaires proposés (C8) : le professionnel en retient un. */}
        {hasSlotOptions(appointment) ? <div className="pt-3"><RequestSlotChoices appointment={appointment} onConfirmed={onBack} /></div> : null}
        {/* Lot 2 : une liste à plat (libellé à gauche, valeur à droite),
            sans cadre ni pastille par ligne — demande de Loïc, « c'est trop ». */}
        <dl className="divide-y divide-animeo-border-soft">
          <SummaryRow label="Prestation" value={appointment.serviceName} />
          <SummaryRow label="Lieu" value={isHomeVisit ? `Domicile · ${appointment.location}` : "Cabinet"} />
          <SummaryRow label="Tarif" value={formatPrice(appointment.price)} />
          {appointment.notes ? <SummaryRow label="Notes" value={appointment.notes} /> : null}
        </dl>
        {appointment.clientId || isHomeVisit || appointment.clientPhone ? (
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 border-t border-animeo-border-soft pt-2">
            {appointment.clientPhone ? (
              <a href={toTelHref(appointment.clientPhone) ?? undefined} className={contactLinkClassName}>
                <Icon name="phone" className="h-4 w-4" />
                {appointmentLabels.call}
              </a>
            ) : null}
            {appointment.clientId ? (
              <a href={`/dashboard/clients/${appointment.clientId}`} className={contactLinkClassName}>
                <Icon name="clients" className="h-4 w-4" />
                {appointmentLabels.clientRecord}
              </a>
            ) : null}
            {isHomeVisit ? (
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(appointment.location)}`} target="_blank" rel="noopener noreferrer" className={contactLinkClassName}>
                <Icon name="map" className="h-4 w-4" />
                Itinéraire
              </a>
            ) : null}
            {mapHref ? (
              <a href={mapHref} className={contactLinkClassName}>
                <MapPinned aria-hidden="true" className="h-4 w-4" />
                {appointmentLabels.showOnMap}
              </a>
            ) : null}
          </div>
        ) : null}
        {appointment.status === "completed" && appointment.completedAutomatically ? (
          <p className="mt-3 rounded-lg bg-animeo-bg px-3 py-2 text-xs font-medium text-animeo-muted">Réalisé automatiquement une fois l’heure passée.</p>
        ) : null}
      </div>

      <div className="space-y-2 border-t border-animeo-border bg-animeo-surface p-4 sm:px-5">
        {acceptable ? (
          <>
            <Button type="button" onClick={async () => { if (await acceptRequest(appointment)) onBack(); }} icon={<Check aria-hidden="true" className="h-4 w-4" />} className="w-full">{appointmentLabels.acceptRequest}</Button>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={onEdit} className="flex-1 whitespace-nowrap">{appointmentLabels.proposeOtherTime}</Button>
              {onCancel ? <Button type="button" variant="danger" onClick={onCancel} className="flex-1 whitespace-nowrap">{appointmentLabels.declineRequest}</Button> : null}
            </div>
          </>
        ) : (
          <>
            {appointment.status === "confirmed" ? (
              <Button type="button" onClick={() => complete(appointment)} disabled={completing} className="w-full">
                {completing ? "…" : appointmentLabels.complete}
              </Button>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {appointment.status === "confirmed" ? (
                <Button type="button" variant="secondary" onClick={() => { onEdit(); focusMoveTarget(); }} className="flex-1">{appointmentLabels.move}</Button>
              ) : null}
              <Button type="button" variant="secondary" onClick={onEdit} className="flex-1">{appointmentLabels.edit}</Button>
              {onCancel && appointment.status === "completed" ? (
                <Button type="button" variant="danger" onClick={onCancel} className="flex-1 whitespace-nowrap">{appointmentLabels.noShow}</Button>
              ) : null}
              {onCancel && (appointment.status === "confirmed" || appointment.status === "pending") ? (
                <Button type="button" variant="danger" onClick={onCancel} className="basis-full whitespace-nowrap">
                  {appointment.status === "pending" ? appointmentLabels.declineRequest : appointmentLabels.cancel}
                </Button>
              ) : null}
            </div>
          </>
        )}
      </div>

      {reminderDialog}
    </div>
  );
}

const contactLinkClassName = "inline-flex min-h-10 items-center gap-1.5 rounded-md text-sm font-medium text-animeo-dark underline-offset-4 transition hover:text-animeo hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark";

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-4 py-2.5 text-sm">
      <dt className="w-24 shrink-0 text-animeo-muted">{label}</dt>
      <dd className="min-w-0 flex-1 whitespace-pre-line font-medium text-animeo-dark">{value}</dd>
    </div>
  );
}

function formatFullDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(year, month - 1, day, 12));
}

function formatPrice(value: number) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(value);
}
