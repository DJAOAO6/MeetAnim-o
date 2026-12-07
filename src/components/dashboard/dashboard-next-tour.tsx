"use client";

import Link from "next/link";
import { useMemo } from "react";
import { DashboardCard, DashboardEmptyState, dashboardFooterLinkClassName } from "@/components/dashboard/dashboard-card";
import { Icon } from "@/components/ui/icon";
import { referenceDate } from "@/components/dashboard/dashboard-date";
import { buildTourMapsLinks } from "@/lib/tour-maps";
import type { Tour, TourAppointment, Zone } from "@/data/tours";

const weekdayOrder = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

function nextOccurrenceInDays(tour: Tour): number | null {
  const today = referenceDate();

  if (tour.dateId) {
    const [year, month, day] = tour.dateId.split("-").map(Number);
    const target = new Date(year, month - 1, day, 12);
    const diff = Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
    return diff >= 0 ? diff : null;
  }

  const dayIndex = weekdayOrder.indexOf(tour.day);
  if (dayIndex === -1) return null;
  const todayIndex = today.getDay() === 0 ? 6 : today.getDay() - 1;
  return (dayIndex - todayIndex + 7) % 7;
}

function dateIdIn(days: number): string {
  const date = referenceDate();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function DashboardNextTour({ tours, zones, tourAppointments }: { tours: Tour[]; zones: Zone[]; tourAppointments: Record<string, TourAppointment[]> }) {
  const next = useMemo(() => {
    const candidates = tours
      .filter((tour) => tour.status === "Active")
      .map((tour) => ({ tour, daysUntil: nextOccurrenceInDays(tour) }))
      .filter((entry): entry is { tour: Tour; daysUntil: number } => entry.daysUntil !== null)
      .sort((first, second) => first.daysUntil - second.daysUntil);

    return candidates[0];
  }, [tours]);
  const nextTour = next?.tour;
  // La journée elle-même (audit du 2026-12-07, A11) : la liste des tournées
  // seule affichait parfois « Aucune journée à venir ».
  const nextTourHref = next ? `/dashboard/tournees?date=${dateIdIn(next.daysUntil)}` : "/dashboard/tournees";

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
      eyebrow="Prochaine tournée"
      title={nextTour ? nextTour.name : "Aucune tournée programmée"}
      subtitle={nextTour ? (zone?.name ?? "Zone non définie") : undefined}
      footer={
        nextTour ? (
          <div className="flex flex-wrap gap-2">
            {mapsResult.links.map((link) => (
              <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-animeo px-4 text-sm font-semibold text-white transition hover:bg-animeo-hover lg:min-h-10">
                <Icon name="car" className="h-4 w-4" />
                {mapsResult.links.length > 1 ? link.label : "Itinéraire"}
              </a>
            ))}
            <Link href={nextTourHref} className={`flex-1 ${dashboardFooterLinkClassName()}`}><Icon name="tournees" className="h-4 w-4" />Voir la tournée</Link>
          </div>
        ) : (
          <Link href="/dashboard/tournees" className={dashboardFooterLinkClassName()}><Icon name="tournees" className="h-4 w-4" />Gérer les tournées</Link>
        )
      }
    >
      {nextTour ? (
        <>
          {/* Les trois repères que l'on cherche avant de partir : combien
              d'arrêts, quelle distance, à quelle heure. */}
          {/* Version sobre : les chiffres à plat, sans cadre gris, et plus de
              carte simulée — un tracé indicatif n'apprenait rien. */}
          <dl className="grid grid-cols-3 gap-2">
            <TourFigure value={String(nextTour.appointmentCount)} label="rendez-vous" />
            <TourFigure value={nextTour.estimatedDistanceKm !== null ? `${Math.round(nextTour.estimatedDistanceKm)} km` : "—"} label="distance" />
            <TourFigure value={nextTour.startTime} label={nextTour.day.toLocaleLowerCase("fr-FR")} />
          </dl>
        </>
      ) : (
        <DashboardEmptyState
          icon="map"
          title="Rien de prévu"
          message="Aucune tournée active n’est programmée dans les prochains jours."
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
