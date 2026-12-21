"use client";

import Link from "next/link";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { hasPermission } from "@/lib/auth/permissions";
import { useMemo } from "react";
import { DashboardCard, DashboardEmptyState, dashboardFooterLinkClassName } from "@/components/dashboard/dashboard-card";
import { Icon } from "@/components/ui/icon";
import { referenceDate } from "@/components/dashboard/dashboard-date";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { buildTourMapsLinks } from "@/lib/tour-maps";
import type { Tour, TourAppointment, Zone } from "@/data/tours";

const departureDayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });

const weekdayOrder = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

/** L'heure de départ (« 09:00 ») est-elle passée, à l'heure du navigateur ? */
function startHasPassed(startTime: string, clockKnown: boolean): boolean {
  if (!clockKnown) return false;
  const [hours, minutes] = startTime.split(":").map(Number);
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes() > hours * 60 + (minutes || 0);
}

function nextOccurrenceInDays(tour: Tour, clockKnown: boolean): number | null {
  const today = referenceDate();

  if (tour.dateId) {
    const [year, month, day] = tour.dateId.split("-").map(Number);
    const target = new Date(year, month - 1, day, 12);
    const diff = Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
    return diff > 0 || (diff === 0 && !startHasPassed(tour.startTime, clockKnown)) ? diff : null;
  }

  const dayIndex = weekdayOrder.indexOf(tour.day);
  if (dayIndex === -1) return null;
  const todayIndex = today.getDay() === 0 ? 6 : today.getDay() - 1;
  const days = (dayIndex - todayIndex + 7) % 7;
  // Déjà partie aujourd'hui : la prochaine, c'est la semaine prochaine.
  return days === 0 && startHasPassed(tour.startTime, clockKnown) ? 7 : days;
}

export function DashboardNextTour({ tours, zones, tourAppointments }: { tours: Tour[]; zones: Zone[]; tourAppointments: Record<string, TourAppointment[]> }) {
  // Sans le droit de gérer les secteurs, leur page se refuse : pas de lien.
  const canManageSectors = hasPermission(useCurrentUser(), "MANAGE_PUBLIC_SETTINGS");
  // L'heure du navigateur seulement après l'hydratation : le rendu serveur ne la connaît pas.
  const mounted = useHasMounted();
  const next = useMemo(() => {
    const candidates = tours
      .filter((tour) => tour.status === "Active")
      .map((tour) => ({ tour, daysUntil: nextOccurrenceInDays(tour, mounted) }))
      .filter((entry): entry is { tour: Tour; daysUntil: number } => entry.daysUntil !== null)
      .sort((first, second) => first.daysUntil - second.daysUntil);

    return candidates[0];
  }, [tours, mounted]);
  const nextTour = next?.tour;
  // La journée elle-même (audit du 2026-12-07, A11) : la liste des tournées
  // seule affichait parfois « Aucune journée à venir ».
  // Les déplacements se gèrent dans Secteurs (décision du 2026-12-19).
  const nextTourHref = "/dashboard/secteurs";

  const departureDate = next ? referenceDate() : null;
  departureDate?.setDate(departureDate.getDate() + (next?.daysUntil ?? 0));

  const zone = zones.find((item) => item.id === nextTour?.zoneId);
  const appointments = nextTour ? tourAppointments[nextTour.id] ?? [] : [];
  const mapsResult = buildTourMapsLinks(
    nextTour?.startCoordinates ?? null,
    appointments.map((appointment) => ({ coordinates: appointment.coordinates })),
  );

  return (
    <DashboardCard
      className="overflow-hidden"
      icon="tournees"
      eyebrow="Prochaine intervention"
      title={nextTour ? nextTour.name : "Aucune intervention programmée"}
      subtitle={nextTour ? (zone?.name ?? "Secteur non défini") : undefined}
      footer={
        nextTour ? (canManageSectors || mapsResult.links.length > 0) && (
          <div className="flex flex-wrap gap-2">
            {mapsResult.links.map((link) => (
              <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-animeo px-4 text-sm font-semibold text-white transition hover:bg-animeo-hover lg:min-h-10">
                <Icon name="car" className="h-4 w-4" />
                {mapsResult.links.length > 1 ? link.label : "Itinéraire"}
              </a>
            ))}
            {canManageSectors ? <Link href={nextTourHref} className={`flex-1 ${dashboardFooterLinkClassName()}`}><Icon name="tournees" className="h-4 w-4" />Voir dans Secteurs</Link> : null}
          </div>
        ) : canManageSectors && (
          <Link href="/dashboard/secteurs" className={dashboardFooterLinkClassName()}><Icon name="tournees" className="h-4 w-4" />Planifier une intervention</Link>
        )
      }
    >
      {nextTour ? (
        <>
          {/* Phase 5 de la refonte de l'accueil : le jour et l'heure de départ
              d'abord, puis combien d'arrêts et quelle distance. */}
          {departureDate ? (
            <p data-testid="tour-departure" className="mb-3 text-sm text-animeo-text">
              <span className="font-medium">Départ</span> {departureDayFormat.format(departureDate)} · <span className="tabular-nums">{nextTour.startTime}</span>
            </p>
          ) : null}
          {nextTour.appointmentCount > 0 ? (
            <dl className="grid grid-cols-2 gap-2">
              <TourFigure value={String(nextTour.appointmentCount)} label="rendez-vous" />
              <TourFigure value={nextTour.estimatedDistanceKm !== null ? `${Math.round(nextTour.estimatedDistanceKm)} km` : "—"} label="distance" />
            </dl>
          ) : (
            <div data-testid="tour-empty" className="rounded-lg border border-dashed border-animeo-border-strong px-4 py-3 text-center text-sm text-animeo-muted">
              Aucun rendez-vous pris pour cette intervention.{" "}
              {canManageSectors ? <Link href={nextTourHref} className="font-semibold text-animeo-dark underline-offset-2 hover:underline">Ajouter des rendez-vous</Link> : null}
            </div>
          )}
        </>
      ) : (
        <DashboardEmptyState
          icon="map"
          title="Rien de prévu"
          message="Aucune intervention n’est programmée dans les prochains jours."
        />
      )}
    </DashboardCard>
  );
}

function TourFigure({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0">
      <dt className="sr-only">{label}</dt>
      <p aria-hidden="true" className="truncate text-xs text-animeo-muted">{label}</p>
      <dd className="truncate text-lg font-semibold tabular-nums text-animeo-dark">{value}</dd>
    </div>
  );
}
