"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AgendaEventPopover } from "@/components/agenda/agenda-event-popover";
import { useAppointments } from "@/components/appointments/appointments-context";
import { statusTone } from "@/components/appointments/appointment-status";
import { DashboardCard, DashboardEmptyState, dashboardHeaderButtonClassName } from "@/components/dashboard/dashboard-card";
import { Icon } from "@/components/ui/icon";
import { dateId, referenceDate } from "@/components/dashboard/dashboard-date";
import type { Appointment } from "@/data/appointments";
import { Button } from "@/components/ui/button";
import { SpeciesGlyph } from "@/components/ui/species-avatar";
import { Building2, Ellipsis, House, MapPin } from "lucide-react";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { haversineDistanceKm } from "@/lib/geo";
import { AVERAGE_SPEED_KMH, ROAD_DETOUR_FACTOR, formatApproxDuration } from "@/lib/tour-estimate";
import type { Coordinates } from "@/data/tours";
import { deNom } from "@/lib/format";

/** Minutes depuis minuit pour « HH:MM ». */
function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/** ≈ minutes de route, même estimation que les tournées (vol d'oiseau × 1,3 à 60 km/h, arrondi à 5 min). */
function roadMinutes(from: Coordinates, to: Coordinates): number {
  const km = haversineDistanceKm(from, to) * ROAD_DETOUR_FACTOR;
  return Math.max(5, Math.round(((km / AVERAGE_SPEED_KMH) * 60) / 5) * 5);
}

function coordinatesOf(appointment: Appointment): Coordinates | null {
  return appointment.latitude != null && appointment.longitude != null ? { lat: appointment.latitude, lng: appointment.longitude } : null;
}

const nextDayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/** L'heure du navigateur, relue chaque minute (« Dans 23 min » reste juste). */
function useMinuteClock(): number | null {
  const mounted = useHasMounted();
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!mounted) return null;
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

/**
 * Planning du jour (refonte de l'accueil, maquette validée le 2026-12-08) :
 * le prochain rendez-vous en avant avec « Dans 23 min », ceux qui sont
 * passés grisés ; à domicile, la ville et un temps de route estimé (≈) depuis
 * l'arrêt précédent, ou le cabinet. Sans rendez-vous aujourd'hui : le
 * prochain à venir. « Nouveau rendez-vous » en bas.
 */
export function DashboardPlanning({ departure = null }: { departure?: Coordinates | null }) {
  const { appointments, saveAppointment, openNewAppointment } = useAppointments();
  const [selection, setSelection] = useState<{ appointment: Appointment; anchorRect: DOMRect } | null>(null);
  const nowMinutes = useMinuteClock();
  const todayId = dateId(referenceDate());

  const todayAppointments = useMemo(() => appointments
    .filter((appointment) => appointment.date === todayId && appointment.status !== "cancelled")
    .sort((first, second) => first.start.localeCompare(second.start)), [appointments, todayId]);

  const nextAppointment = useMemo(() => (todayAppointments.length > 0 ? null : appointments
    .filter((appointment) => appointment.date > todayId && appointment.status !== "cancelled")
    .sort((first, second) => `${first.date}T${first.start}`.localeCompare(`${second.date}T${second.start}`))[0] ?? null), [appointments, todayAppointments.length, todayId]);

  // Le rendez-vous à venir (ou en cours) le plus proche : celui qu'on met en avant.
  const highlightedId = nowMinutes === null ? null
    : todayAppointments.find((appointment) => minutesOf(appointment.start) + appointment.duration > nowMinutes)?.id ?? null;

  // Route estimée vers chaque visite à domicile : depuis la visite à domicile
  // précédente si elle est localisée, sinon depuis le cabinet (ou le départ).
  const travel = useMemo(() => {
    const result = new Map<string, number>();
    let previous: Coordinates | null = departure;
    for (const appointment of todayAppointments) {
      const here = appointment.mode === "home" ? coordinatesOf(appointment) : departure;
      if (appointment.mode === "home" && here && previous) result.set(appointment.id, roadMinutes(previous, here));
      if (here) previous = here;
    }
    return result;
  }, [todayAppointments, departure]);


  return (
    <DashboardCard
      icon="agenda"
      title="Planning du jour"
      // Le nombre de rendez-vous suit le titre ; la date est dans la carte
      // date et heure, en haut de page.
      count={todayAppointments.length > 0 ? { value: todayAppointments.length, label: "rendez-vous" } : undefined}
      // Sur téléphone, le résumé du haut de l'accueil porte déjà ce bouton.
      footer={(
        <div className="max-md:hidden">
          <Button type="button" onClick={() => openNewAppointment()} icon={<Icon name="calendarPlus" className="h-4 w-4" />} className="w-full justify-center">
            Nouveau rendez-vous
          </Button>
        </div>
      )}
      action={<Link href="/dashboard/agenda" className={dashboardHeaderButtonClassName}><Icon name="agenda" className="h-4 w-4" /><span className="sm:hidden">Agenda</span><span className="max-sm:hidden">Ouvrir l’agenda</span></Link>}
    >
      <>
        {todayAppointments.length > 0 ? (
          <ol className="-mx-[var(--dashboard-card-padding)] divide-y divide-animeo-border-soft border-t border-animeo-border-soft">
            {todayAppointments.map((appointment) => {
              const end = minutesOf(appointment.start) + appointment.duration;
              const past = nowMinutes !== null && end <= nowMinutes;
              const highlighted = appointment.id === highlightedId;
              const untilStart = nowMinutes === null ? null : minutesOf(appointment.start) - nowMinutes;
              const badge = !highlighted || untilStart === null ? null : untilStart > 0 ? `Dans ${formatApproxDuration(untilStart)}` : "En cours";
              return (
                <TimelineRow
                  key={appointment.id}
                  appointment={appointment}
                  past={past}
                  highlighted={highlighted}
                  badge={badge}
                  travelMinutes={travel.get(appointment.id) ?? null}
                  onSelect={(selectedAppointment, anchorRect) => setSelection({ appointment: selectedAppointment, anchorRect })}
                />
              );
            })}
          </ol>
        ) : nextAppointment ? (
          <div className="-mx-[var(--dashboard-card-padding)] border-t border-animeo-border-soft">
            <p className="px-[var(--dashboard-card-padding)] pt-3 text-sm text-animeo-muted">
              Aucun rendez-vous aujourd’hui. Le prochain, <span className="font-medium text-animeo-dark">{nextDayFormatter.format(new Date(`${nextAppointment.date}T12:00:00`))}</span> :
            </p>
            <ol>
              <TimelineRow
                appointment={nextAppointment}
                past={false}
                highlighted={false}
                badge={null}
                travelMinutes={null}
                onSelect={(selectedAppointment, anchorRect) => setSelection({ appointment: selectedAppointment, anchorRect })}
              />
            </ol>
          </div>
        ) : (
          <DashboardEmptyState title="Aucun rendez-vous aujourd’hui" message="Votre journée est libre pour le moment." />
        )}
      </>

      {selection ? (
        <AgendaEventPopover
          key={selection.appointment.id}
          appointment={selection.appointment}
          anchorRect={selection.anchorRect}
          onSave={saveAppointment}
          onClose={() => setSelection(null)}
        />
      ) : null}
    </DashboardCard>
  );
}

/**
 * Où a lieu le rendez-vous, dit deux fois : une icône pour le repérer d'un
 * coup d'œil, puis un point de couleur et le mot (retour de Loïc : l'icône
 * seule ne suffisait pas, le texte seul faisait trop de texte).
 */
const placeStyles = {
  cabinet: { label: "Cabinet", Icon: Building2, tile: "bg-place-cabinet-soft text-place-cabinet-text", dot: "bg-place-cabinet" },
  home: { label: "Domicile", Icon: House, tile: "bg-place-home-soft text-place-home-text", dot: "bg-place-home" },
  sector: { label: "En secteur", Icon: MapPin, tile: "bg-place-sector-soft text-place-sector-text", dot: "bg-place-sector" },
} as const;

function TimelineRow({ appointment, past, highlighted, badge, travelMinutes, onSelect }: {
  appointment: Appointment;
  /** Terminé : grisé. */
  past: boolean;
  /** Le prochain (ou celui en cours) : mis en avant. */
  highlighted: boolean;
  badge: string | null;
  travelMinutes: number | null;
  onSelect: (appointment: Appointment, anchorRect: DOMRect) => void;
}) {
  const isHomeVisit = appointment.mode === "home";
  const pending = appointment.status === "pending";
  const place = placeStyles[isHomeVisit ? (appointment.interventionId || appointment.inSector ? "sector" : "home") : "cabinet"];
  const rowRef = useRef<HTMLDivElement>(null);

  function handleSelect() {
    if (!rowRef.current) return;
    onSelect(appointment, rowRef.current.getBoundingClientRect());
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleSelect();
    }
  }

  return (
    <li>
      <div
        ref={rowRef}
        role="button"
        tabIndex={0}
        onClick={handleSelect}
        onKeyDown={handleKeyDown}
        aria-label={`Voir le rendez-vous ${deNom(appointment.animalName)}${appointment.animalSpecies ? ` (${appointment.animalSpecies.toLocaleLowerCase("fr-FR")})` : ""} à ${appointment.start}, ${place.label.toLocaleLowerCase("fr-FR")}${badge ? `, ${badge.toLocaleLowerCase("fr-FR")}` : ""}${pending ? ", demande en attente" : ""}${past ? ", passé" : ""}`}
        data-highlighted={highlighted || undefined}
        data-past={past || undefined}
        className={`flex min-h-14 cursor-pointer items-center gap-3 px-[var(--dashboard-card-padding)] py-2.5 outline-none transition focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-animeo-dark sm:gap-4 ${highlighted ? "bg-animeo-soft/60 hover:bg-animeo-soft" : "hover:bg-animeo-bg"}`}
      >
        {/* Passé : texte secondaire plutôt que transparence, qui faisait tomber
            le contraste sous 4,5:1 ; seuls l'icône et le point s'estompent. */}
        <span className={`w-11 shrink-0 text-sm font-medium tabular-nums ${past ? "text-animeo-muted" : "text-animeo-dark"}`}>{appointment.start}</span>
        <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${place.tile} ${past ? "opacity-50" : ""}`}>
          <place.Icon className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          {/* Texte continu : sur téléphone, il passe à la ligne sans laisser
              l'icône ou le lieu seuls dans leur colonne. */}
          <span className={`block text-sm font-medium sm:truncate ${past ? "text-animeo-muted" : "text-animeo-dark"}`}>
            {/* L'espèce, silhouette et nom (lot 2, demande de Loïc). */}
            <SpeciesGlyph species={appointment.animalSpecies} className="mr-1.5 inline-block h-4 w-4 align-[-3px]" />
            {appointment.animalName}
            {appointment.animalSpecies ? <span className="font-normal"> ({appointment.animalSpecies.toLocaleLowerCase("fr-FR")})</span> : null}
            <span className="font-normal text-animeo-muted"> · {appointment.clientName}</span>
            {badge ? <span className="ml-2 inline-block rounded-full bg-animeo px-2 py-0.5 align-[1px] text-xs font-semibold leading-tight text-white">{badge}</span> : null}
            {/* Une demande pas encore acceptée se distingue d'un rendez-vous
                confirmé sans ouvrir la fiche (recette du 2026-12-15, QA-07). */}
            {pending ? <span className={`ml-2 inline-block rounded-full px-2 py-0.5 align-[1px] text-xs font-semibold leading-tight ${statusTone("pending").chip}`}>En attente</span> : null}
          </span>
          <span className="block text-xs text-animeo-muted sm:truncate">
            {/* Sur téléphone, le lieu passe sous le nom : la colonne de droite n'a pas la place. */}
            <span aria-hidden="true" className="sm:hidden">
              <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${place.dot}`} />
              {place.label} ·{" "}
            </span>
            {[
              appointment.serviceName,
              `${appointment.duration} min`,
              // À domicile : la ville (l'adresse complète est dans la fiche) et la route estimée.
              isHomeVisit ? (appointment.city || appointment.location) : null,
              isHomeVisit && travelMinutes !== null ? `≈ ${formatApproxDuration(travelMinutes)} de route` : null,
            ].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span aria-hidden="true" className="hidden shrink-0 items-center gap-1.5 text-xs text-animeo-muted sm:flex sm:w-20">
          <span className={`h-1.5 w-1.5 rounded-full ${place.dot}`} />
          {place.label}
        </span>
        <Ellipsis aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted" />
      </div>
    </li>
  );
}
