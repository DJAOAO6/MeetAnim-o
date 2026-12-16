"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { DashboardCard, DashboardEmptyState } from "@/components/dashboard/dashboard-card";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { SpeciesGlyph } from "@/components/ui/species-avatar";
import { useHasMounted } from "@/components/ui/use-has-mounted";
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
 * Demandes de rendez-vous en attente (refonte de l'accueil, phase 5 ; chantier
 * 4.1 du 2026-12-16) : l'espèce, l'animal et son propriétaire, le créneau
 * demandé et depuis quand la demande attend. Chaque ligne s'ouvre d'un clic
 * dans la gestion des rendez-vous, où l'on accepte, propose un autre horaire
 * ou refuse ; la carte n'a plus de bouton d'action par ligne.
 */
export function DashboardRequestsCard() {
  const { appointments, openManager } = useAppointments();
  const now = useNow();
  const pending = useMemo(
    () => appointments
      .filter((appointment) => appointment.status === "pending")
      .sort((first, second) => `${first.date}T${first.start}`.localeCompare(`${second.date}T${second.start}`)),
    [appointments],
  );
  const visible = pending.slice(0, 4);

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
        <ul className="-mx-2 divide-y divide-animeo-border-soft">
          {visible.map((appointment) => (
            <RequestRow key={appointment.id} appointment={appointment} now={now} onOpen={() => openManager(appointment.id)} />
          ))}
        </ul>
      ) : (
        <DashboardEmptyState title="Aucune demande en attente" message="Les demandes reçues par votre page de réservation apparaîtront ici." />
      )}
    </DashboardCard>
  );
}

function RequestRow({ appointment, now, onOpen }: { appointment: Appointment; now: Date | null; onOpen: () => void }) {
  const name = appointment.animalName || appointment.clientName;
  const species = appointment.animalSpecies ? appointment.animalSpecies.toLocaleLowerCase("fr-FR") : null;
  const age = appointment.requestedAt && now ? requestAgeLabel(appointment.requestedAt, now) : null;
  const choices = appointment.slotOptions && appointment.slotOptions.length > 1 ? appointment.slotOptions.length : 0;

  return (
    <li data-testid="dashboard-request">
      <button
        type="button"
        onClick={onOpen}
        className="group flex min-h-16 w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left outline-none transition-colors hover:bg-animeo-surface focus-visible:ring-2 focus-visible:ring-animeo"
      >
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-animeo-soft text-animeo-dark">
          <SpeciesGlyph species={appointment.animalSpecies} className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">
            <span className="font-medium text-animeo-dark">{name}</span>
            {species && appointment.animalName ? <span className="text-animeo-muted"> ({species})</span> : null}
            {appointment.animalName && appointment.clientName ? <span className="text-animeo-muted"> · {appointment.clientName}</span> : null}
          </span>
          <span className="block truncate text-xs text-animeo-muted">
            {slotLabel(appointment)}
            {choices ? ` · ${choices} horaires proposés` : ""}
          </span>
          {/* Troisième ligne, toute la largeur au nom ; la ligne existe dès le
              premier affichage, l'âge s'y inscrit sans rien décaler. */}
          <span className="mt-0.5 block text-xs text-animeo-muted">
            {age ? <>Reçue <span data-testid="request-age">{age}</span></> : <span aria-hidden="true">&nbsp;</span>}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted transition-colors group-hover:text-animeo-dark" />
      </button>
    </li>
  );
}
