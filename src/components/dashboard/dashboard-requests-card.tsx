"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CalendarClock, XCircle } from "lucide-react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useConfirmCancellation } from "@/components/appointments/use-confirm-cancellation";
import { DashboardCard, DashboardEmptyState } from "@/components/dashboard/dashboard-card";
import { ActionMenu, shouldOpenUpward } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { SpeciesGlyph } from "@/components/ui/species-avatar";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { notify } from "@/lib/notify";
import type { Appointment } from "@/data/appointments";

const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase("fr-FR") + text.slice(1);
}

/** « Jeu. 10 déc. · 14h00 · Cabinet » */
function slotLabel(appointment: Appointment): string {
  const day = capitalize(dayFormat.format(new Date(`${appointment.date}T12:00:00`)));
  return `${day} · ${appointment.start.replace(":", "h")} · ${appointment.mode === "cabinet" ? "Cabinet" : "À domicile"}`;
}

/** Âge d'une demande : « il y a 5 min », « il y a 2 h », « hier », « il y a 3 j ». */
export function requestAgeLabel(requestedAt: string, now: Date): string {
  const received = new Date(requestedAt);
  const minutes = Math.max(0, Math.floor((now.getTime() - received.getTime()) / 60_000));
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (received >= startOfToday) return `il y a ${Math.floor(minutes / 60)} h`;
  const startOfReceivedDay = new Date(received.getFullYear(), received.getMonth(), received.getDate());
  const days = Math.round((startOfToday.getTime() - startOfReceivedDay.getTime()) / (24 * 60 * 60 * 1000));
  return days <= 1 ? "hier" : `il y a ${days} j`;
}

/** L'heure du navigateur, relue chaque minute ; null avant l'hydratation. */
function useNow(): Date | null {
  const mounted = useHasMounted();
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return mounted ? new Date() : null;
}

/**
 * Demandes de rendez-vous en attente (refonte de l'accueil, phase 5, maquette
 * validée le 2026-12-08) : l'espèce, l'animal et son propriétaire, le créneau
 * demandé, depuis quand la demande attend, puis « Accepter » d'un clic et
 * « Répondre » pour les trois réponses possibles — accepter, proposer un autre
 * horaire, refuser.
 */
export function DashboardRequestsCard() {
  const { appointments, openManager, acceptRequest, updateAppointmentStatus } = useAppointments();
  const confirmCancellation = useConfirmCancellation();
  const now = useNow();
  const pending = useMemo(
    () => appointments
      .filter((appointment) => appointment.status === "pending")
      .sort((first, second) => `${first.date}T${first.start}`.localeCompare(`${second.date}T${second.start}`)),
    [appointments],
  );
  const visible = pending.slice(0, 4);

  async function decline(appointment: Appointment) {
    if (!(await confirmCancellation(appointment))) return;
    const result = await updateAppointmentStatus(appointment.id, "cancelled");
    if (!result.ok) { notify.error(result.error ?? "Une erreur est survenue."); return; }
    notify.success("Demande refusée — le créneau est de nouveau libre.");
  }

  function reschedule(appointment: Appointment) {
    notify.info("Choisissez le nouvel horaire puis enregistrez : le client reçoit la proposition.");
    openManager(appointment.id, { reschedule: true });
  }

  return (
    <DashboardCard
      icon="calendarClock"
      tone={pending.length > 0 ? "warning" : "neutral"}
      title="Demandes en attente"
      count={pending.length > 0 ? { value: pending.length, label: "demandes" } : undefined}
      footer={pending.length > 0 ? (
        <Button type="button" variant="secondary" className="w-full" onClick={() => openManager(undefined, { pendingOnly: true })} icon={<Icon name="calendarClock" className="h-4 w-4" />}>
          {pending.length > 1 ? `Voir les ${pending.length} demandes` : "Voir la demande"}
        </Button>
      ) : null}
    >
      {visible.length > 0 ? (
        <ul className="divide-y divide-animeo-border-soft">
          {visible.map((appointment) => (
            <RequestRow
              key={appointment.id}
              appointment={appointment}
              now={now}
              onAccept={() => void acceptRequest(appointment)}
              onReschedule={() => reschedule(appointment)}
              onDecline={() => void decline(appointment)}
              onOpen={() => openManager(appointment.id)}
            />
          ))}
        </ul>
      ) : (
        <DashboardEmptyState title="Aucune demande en attente" message="Les demandes reçues par votre page de réservation apparaîtront ici." />
      )}
    </DashboardCard>
  );
}

function RequestRow({ appointment, now, onAccept, onReschedule, onDecline, onOpen }: {
  appointment: Appointment;
  now: Date | null;
  onAccept: () => void;
  onReschedule: () => void;
  onDecline: () => void;
  onOpen: () => void;
}) {
  const name = appointment.animalName || appointment.clientName;
  const species = appointment.animalSpecies ? appointment.animalSpecies.toLocaleLowerCase("fr-FR") : null;
  // Plusieurs horaires proposés : on en retient un dans la fiche, pas d'acceptation d'un bloc.
  const canAcceptDirectly = (appointment.slotOptions?.length ?? 0) <= 1;
  const age = appointment.requestedAt && now ? requestAgeLabel(appointment.requestedAt, now) : null;

  return (
    <li data-testid="dashboard-request" className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 first:pt-0">
      <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-animeo-soft text-animeo-dark">
        <SpeciesGlyph species={appointment.animalSpecies} className="h-5 w-5" />
      </span>
      <button type="button" onClick={onOpen} className="min-h-11 min-w-0 flex-1 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-animeo">
        <span className="block truncate text-sm">
          <span className="font-medium text-animeo-dark">{name}</span>
          {species && appointment.animalName ? <span className="text-animeo-muted"> ({species})</span> : null}
          {appointment.animalName && appointment.clientName ? <span className="text-animeo-muted"> · {appointment.clientName}</span> : null}
        </span>
        <span className="block truncate text-xs text-animeo-muted">
          {slotLabel(appointment)}
          {appointment.slotOptions && appointment.slotOptions.length > 1 ? ` · ${appointment.slotOptions.length} horaires proposés` : ""}
        </span>
      </button>
      {age ? (
        <span data-testid="request-age" className="shrink-0 self-start rounded-full bg-animeo-bg px-2 py-0.5 text-xs whitespace-nowrap text-animeo-muted">
          {age}
        </span>
      ) : null}
      <span className="flex w-full items-center justify-end gap-2 pl-12">
        {canAcceptDirectly ? (
          <Button type="button" size="sm" className="max-sm:min-h-11" onClick={onAccept} aria-label={`Accepter la demande — ${name}`} icon={<Check aria-hidden="true" className="h-4 w-4" />}>
            Accepter
          </Button>
        ) : null}
        <ReplyMenu name={name} canAcceptDirectly={canAcceptDirectly} onAccept={onAccept} onReschedule={onReschedule} onDecline={onDecline} />
      </span>
    </li>
  );
}

/** « Répondre » : les trois réponses à une demande, dans le menu du produit. */
function ReplyMenu({ name, canAcceptDirectly, onAccept, onReschedule, onDecline }: {
  name: string;
  canAcceptDirectly: boolean;
  onAccept: () => void;
  onReschedule: () => void;
  onDecline: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [upward, setUpward] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const items = [
    ...(canAcceptDirectly ? [{ label: "Accepter", icon: <Check aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: onAccept }] : []),
    { label: "Décaler…", icon: <CalendarClock aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: onReschedule },
    { label: "Refuser…", icon: <XCircle aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: onDecline, destructive: true },
  ];
  const label = `Répondre à la demande — ${name}`;

  function toggle() {
    if (!open && containerRef.current) setUpward(shouldOpenUpward(containerRef.current, items.length));
    setOpen((current) => !current);
  }

  return (
    <div ref={containerRef} className="relative">
      <Button
        ref={triggerRef}
        type="button"
        size="sm" className="max-sm:min-h-11"
        variant="secondary"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(event) => { if (event.key === "ArrowDown" && !open) { event.preventDefault(); toggle(); } }}
        icon={<Icon name="reply" className="h-4 w-4" />}
      >
        Répondre
      </Button>
      <ActionMenu
        open={open}
        onClose={(returnFocus) => { setOpen(false); if (returnFocus) triggerRef.current?.focus(); }}
        items={items}
        label={label}
        sheetTitle={name}
        containerRef={containerRef}
        side={upward ? "top" : "bottom"}
      />
    </div>
  );
}
