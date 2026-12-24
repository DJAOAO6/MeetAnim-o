"use client";

import { focusMoveTarget } from "@/components/appointments/appointment-when-section";
import { RequestSlotChoices, hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { RequestClientMatchNotice } from "@/components/appointments/request-client-match";
import { useEffect, useRef } from "react";
import { CalendarClock, CalendarDays, Check, ChevronLeft, CircleCheck, Clock, Copy, HandHeart, MessageSquare, MoveRight, Navigation, PawPrint, Pencil, Phone, RotateCcw, UserRound, XCircle } from "lucide-react";
import type { AppointmentAction } from "@/components/appointments/appointment-actions-menu";
import type { Appointment } from "@/data/appointments";
import { appointmentLabels } from "@/components/appointments/appointment-labels";
import { statusBadgeOf } from "@/components/appointments/appointment-status";
import { ActionTile, ActionTiles, AppointmentPlace, AppointmentTimeBlock, CancelButton, InfoRow, LinkRow, useLastSession } from "@/components/appointments/appointment-card-parts";
import { directionsHref } from "@/components/appointments/appointment-sheet";
import { formatEuros } from "@/lib/format";
import { useAppointmentActions } from "@/components/appointments/use-appointment-actions";
import { useMapLink } from "@/components/clients/use-map-link";
import { Button } from "@/components/ui/button";
import { ActionMenuButton } from "@/components/ui/action-menu";
import { CloseButton } from "@/components/ui/close-button";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import { toTelHref } from "@/lib/phone";

export type DetailsAction = AppointmentAction | "agenda" | "openMap";

/**
 * Fiche du rendez-vous sélectionné (maquettes 3 et 8) : à droite de la liste
 * sur grand écran, à sa place en dessous de 1100 px.
 *
 * Rien n'y est modifiable : « Modifier » ouvre le formulaire complet, pour
 * qu'un champ ne puisse pas changer par mégarde pendant qu'on lit. Les
 * actions restent en bas, toujours en vue.
 */
export function AppointmentDetailsPanel({ appointment, onClose, onLeave, onAction, actions }: {
  appointment: Appointment;
  /** Croix (grand écran) ou « Retour à la liste » (en dessous de 1100 px). */
  onClose: () => void;
  /** Ferme toute la fenêtre de gestion (départ vers l'agenda). */
  onLeave: () => void;
  onAction: (action: DetailsAction) => void;
  /**
   * Gestes de fin de consultation, fournis par la fenêtre : une seconde
   * instance afficherait une seconde proposition de rappel.
   */
  actions: ReturnType<typeof useAppointmentActions>;
}) {
  const tone = statusBadgeOf(appointment);
  const multi = hasSlotOptions(appointment);
  const telHref = appointment.clientPhone ? toTelHref(appointment.clientPhone) : null;
  const { complete, completing } = actions;
  const lastSession = useLastSession(appointment);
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

  const statusChip = (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${tone.chip}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
      {tone.label}
    </span>
  );
  const identity = (chip?: React.ReactNode) => (
    <>
      <SpeciesAvatar species={appointment.animalSpecies} photo={appointment.animalPhoto} size={52} />
      <div className="min-w-0">
        <h3 className="text-xl font-bold leading-tight text-animeo-dark [overflow-wrap:anywhere]">{appointment.animalName}</h3>
        <p className="mt-0.5 text-sm text-animeo-muted [overflow-wrap:anywhere]">{[appointment.animalSpecies, appointment.clientName].filter(Boolean).join(" · ")}</p>
        {chip ? <div className="mt-1">{chip}</div> : null}
      </div>
    </>
  );

  return (
    <article ref={articleRef} tabIndex={-1} aria-label={`Fiche du rendez-vous : ${appointment.animalName}`} className="flex h-full min-h-0 flex-col outline-none">
      <header className="flex shrink-0 items-center gap-2 border-b border-animeo-border-soft px-4 py-3 min-[1100px]:border-b-0 min-[1100px]:px-6 min-[1100px]:pb-0 min-[1100px]:pt-5">
        <button type="button" onClick={onClose} className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-sm font-semibold text-animeo-dark outline-none hover:underline focus-visible:ring-2 focus-visible:ring-animeo min-[1100px]:hidden md:handheld:hidden">
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          Retour à la liste
        </button>
        {/* À côté de la liste, la place compte : l'animal partage la ligne des boutons. */}
        <div className="hidden min-w-0 flex-1 items-center gap-3 min-[1100px]:flex md:handheld:flex">{identity(statusChip)}</div>
        <span className="ml-auto min-[1100px]:hidden md:handheld:hidden">{statusChip}</span>
        <ActionMenuButton label={`Plus d’actions : ${appointment.animalName}`} sheetTitle={`${appointment.animalName} · ${appointment.start}`} items={menuItems} />
        <CloseButton onClick={onClose} className="max-[1099px]:hidden md:handheld:inline-flex!" />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 min-[1100px]:px-6">
        <div className="mb-4 flex items-center gap-3 min-[1100px]:hidden md:handheld:hidden">{identity()}</div>

        <div className="space-y-3.5">
          <RequestClientMatchNotice appointment={appointment} />
          <AppointmentTimeBlock appointment={appointment} />
          {multi ? <RequestSlotChoices appointment={appointment} onLeave={onLeave} /> : null}

          <ActionTiles>
            {telHref ? <ActionTile href={telHref} icon={<Phone aria-hidden="true" />} label={appointmentLabels.call} ariaLabel={`${appointmentLabels.call} ${appointment.clientName} (${appointment.clientPhone})`} /> : null}
            {/* Itinéraire : gardé (décision du 2026-12-16), à domicile seulement. */}
            {appointment.mode === "home" && appointment.location ? <ActionTile external href={directionsHref(appointment)} icon={<Navigation aria-hidden="true" />} label="Itinéraire" /> : null}
            <ActionTile onClick={() => onAction("agenda")} icon={<CalendarDays aria-hidden="true" />} label={appointmentLabels.showOnAgenda} />
          </ActionTiles>

          <AppointmentPlace compact appointment={appointment} mapHref={mapHref} onOpenMap={() => onAction("openMap")} />

          <div>
            <dl className="divide-y divide-animeo-border-soft">
              <InfoRow icon={<HandHeart />} label="Prestation">
                <span className="flex justify-between gap-3"><span className="min-w-0">{appointment.serviceName}</span><span className="shrink-0 tabular-nums">{formatEuros(appointment.price)}</span></span>
              </InfoRow>
              {lastSession ? <InfoRow icon={<Clock />} label="Dernière séance">{lastSession}</InfoRow> : null}
              {appointment.notes.trim() ? <InfoRow icon={<MessageSquare />} label="Message du client">{appointment.notes.trim()}</InfoRow> : null}
            </dl>
            {appointment.clientId ? (
              <LinkRow icon={<UserRound />} name={appointment.clientName} label={appointmentLabels.clientRecord} href={`/dashboard/clients/${appointment.clientId}`} onOpen={() => onAction("openClient")} />
            ) : null}
            {appointment.clientId && appointment.animalId ? (
              <LinkRow icon={<PawPrint />} name={appointment.animalName} label={appointmentLabels.animalRecord} href={`/dashboard/clients/${appointment.clientId}?animal=${appointment.animalId}`} onOpen={() => onAction("openAnimal")} />
            ) : null}
          </div>

          {appointment.status === "completed" && appointment.completedAutomatically ? (
            <p className="rounded-lg bg-animeo-bg px-3 py-2 text-xs font-medium text-animeo-muted">Réalisé automatiquement une fois l’heure passée.</p>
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
            <Button type="button" variant="secondary" onClick={() => onAction("reschedule")} icon={<CalendarClock aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.proposeOtherTime}</Button>
            <CancelButton onClick={() => onAction("decline")} label={appointmentLabels.declineRequest} />
          </>
        ) : null}

        {appointment.status === "confirmed" ? (
          <>
            <Button type="button" onClick={() => complete(appointment)} disabled={completing} icon={<CircleCheck aria-hidden="true" className="h-4 w-4" />}>
              {completing ? "Enregistrement…" : appointmentLabels.complete}
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" onClick={() => { onAction("edit"); focusMoveTarget(); }} icon={<MoveRight aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.move}</Button>
              <Button type="button" variant="secondary" onClick={() => onAction("edit")} icon={<Pencil aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.edit}</Button>
            </div>
            <CancelButton onClick={() => onAction("cancel")} label={appointmentLabels.cancel} />
          </>
        ) : null}

        {appointment.status === "completed" || appointment.status === "cancelled" ? (
          <Button type="button" variant="secondary" onClick={() => onAction("duplicate")} icon={<RotateCcw aria-hidden="true" className="h-4 w-4" />}>{appointmentLabels.resume}</Button>
        ) : null}
      </footer>
    </article>
  );
}
