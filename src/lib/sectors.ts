import "server-only";
import type { ScopedPrismaClient } from "@/lib/db";
import { parisDateId } from "@/lib/paris-time";
import { parseDateIdToLocalNoon, toLocalDateId } from "@/lib/booking-validation";
import { parsePerimeter, pointInPerimeter, type SectorPerimeter } from "@/lib/interventions";
import { outsideServiceArea, serviceAreaOf } from "@/lib/service-area";
import { getMapClientSummaries } from "@/lib/map-clients";
import {
  addDays, clientsInPerimeter, minutesOf, occurrencesBetween, toPlanned,
  type InterventionView, type OccurrenceView, type SectorMapClient, type SectorsPageData, type SectorView,
} from "@/lib/sectors-shared";
import type { TourRecurrence } from "@/data/tours";
import type { Zone } from "@/generated/prisma/client";

/** Fenêtres de la liste : ce qui vient sur deux mois, ce qui est passé sur deux mois. */
export const UPCOMING_DAYS = 62;
export const PAST_DAYS = 62;

const RECURRENCES: TourRecurrence[] = ["Toutes les semaines", "Toutes les deux semaines", "Tous les mois", "Une seule fois"];

/** Le périmètre d'une zone, si elle en a un ; les zones d'avant la refonte décrites par un rayon en ont un. */
export function zonePerimeter(zone: Pick<Zone, "name" | "kind" | "officialCode" | "geometry" | "centerLabel" | "centerLatitude" | "centerLongitude" | "radiusKm">): SectorPerimeter | null {
  if (zone.centerLatitude == null || zone.centerLongitude == null) return null;
  const center = { lat: zone.centerLatitude, lng: zone.centerLongitude };
  const label = zone.centerLabel?.trim() || zone.name;
  if (!zone.kind || zone.kind === "RADIUS") {
    return zone.radiusKm ? parsePerimeter({ kind: "RADIUS", label, center, radiusKm: zone.radiusKm }) : null;
  }
  return parsePerimeter({ kind: zone.kind, label, code: zone.officialCode ?? "", center, geometry: zone.geometry });
}

function dayBounds(dateId: string): { gte: Date; lt: Date } {
  const noon = parseDateIdToLocalNoon(dateId);
  return {
    gte: new Date(noon.getFullYear(), noon.getMonth(), noon.getDate()),
    lt: new Date(noon.getFullYear(), noon.getMonth(), noon.getDate() + 1),
  };
}

export async function getSectorsPageData(db: ScopedPrismaClient): Promise<SectorsPageData> {
  const today = parisDateId();
  const [zones, tours, clientRows, profile, legacyTourCount] = await Promise.all([
    db.zone.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" } }),
    db.tour.findMany({ where: { status: "ACTIVE", zoneVersion: { not: null } }, orderBy: { startTime: "asc" } }),
    getMapClientSummaries(),
    db.businessProfile.findFirst({
      select: { latitude: true, longitude: true, serviceAreaLabel: true, serviceAreaLatitude: true, serviceAreaLongitude: true, serviceAreaRadiusKm: true },
    }),
    db.tour.count({ where: { status: "ACTIVE", zoneVersion: null } }),
  ]);

  const clients: SectorMapClient[] = clientRows.flatMap((client) => client.locations.map((location) => ({
    id: location.key,
    clientId: client.id,
    name: client.ownerName,
    detail: location.placeName ? `${location.placeName} · ${location.city}` : [location.postalCode, location.city].filter(Boolean).join(" "),
    lat: location.coordinates.lat,
    lng: location.coordinates.lng,
    species: (client.animals.find((animal) => location.animalIds.includes(animal.id)) ?? client.animals[0])?.species ?? null,
  })));
  const serviceArea = profile ? serviceAreaOf(profile) : null;

  const interventions: InterventionView[] = tours.flatMap((tour) => {
    const perimeter = parsePerimeter(tour.perimeterSnapshot);
    if (!perimeter || !tour.dateId) return [];
    return [{
      id: tour.id,
      name: tour.name,
      sectorId: tour.zoneId,
      sectorVersion: tour.zoneVersion ?? 1,
      perimeter,
      recurrence: RECURRENCES.includes(tour.recurrence as TourRecurrence) ? (tour.recurrence as TourRecurrence) : "Une seule fois",
      day: tour.day,
      dateId: tour.dateId,
      recurrenceUntil: tour.recurrenceUntil,
      skippedDates: tour.skippedDates ?? [],
      start: tour.startTime,
      end: tour.endTime,
      policy: tour.policy,
      published: tour.published,
      note: tour.note ?? "",
      outsideUsualArea: outsideServiceArea(serviceArea, perimeter.center) !== null,
    }];
  });

  const upcomingDates = interventions.flatMap((item) => occurrencesBetween(toPlanned(item), today, addDays(today, UPCOMING_DAYS)).map((dateId) => ({ item, dateId })));
  const pastDates = interventions.flatMap((item) => occurrencesBetween(toPlanned(item), addDays(today, -PAST_DAYS), addDays(today, -1)).map((dateId) => ({ item, dateId })));

  // Les rendez-vous de toutes les journées concernées, en une requête.
  const allDates = [...upcomingDates, ...pastDates].map((entry) => entry.dateId);
  const appointments = allDates.length === 0 ? [] : await db.appointment.findMany({
    where: {
      status: { not: "CANCELLED" },
      date: { gte: dayBounds(allDates.reduce((a, b) => (a < b ? a : b))).gte, lt: dayBounds(allDates.reduce((a, b) => (a > b ? a : b))).lt },
      OR: [{ interventionId: { in: interventions.map((item) => item.id) } }, { mode: "DOMICILE" }],
    },
    select: { date: true, start: true, duration: true, status: true, mode: true, interventionId: true, latitude: true, longitude: true },
  });

  const count = ({ item, dateId }: { item: InterventionView; dateId: string }): OccurrenceView => {
    let confirmed = 0;
    let pending = 0;
    for (const appointment of appointments) {
      if (toLocalDateId(appointment.date) !== dateId) continue;
      const linked = appointment.interventionId === item.id;
      // Un rendez-vous à domicile pris avant la programmation, ou à la main,
      // compte s'il tombe dans la plage et dans le secteur.
      const inWindow = minutesOf(appointment.start) >= minutesOf(item.start) && minutesOf(appointment.start) < minutesOf(item.end);
      const located = appointment.latitude != null && appointment.longitude != null ? { lat: appointment.latitude, lng: appointment.longitude } : null;
      const inside = !appointment.interventionId && appointment.mode === "DOMICILE" && inWindow && pointInPerimeter(located, item.perimeter);
      if (!linked && !inside) continue;
      if (appointment.status === "PENDING") pending += 1;
      else confirmed += 1;
    }
    return { interventionId: item.id, dateId, confirmed, pending };
  };

  const byDate = (a: OccurrenceView, b: OccurrenceView) => a.dateId.localeCompare(b.dateId);
  const upcoming = upcomingDates.map(count).sort(byDate);
  const past = pastDates.map(count).sort(byDate).reverse();

  const sectors: SectorView[] = zones.flatMap((zone) => {
    const perimeter = zonePerimeter(zone);
    if (!perimeter) return [];
    return [{
      id: zone.id,
      name: zone.name,
      perimeter,
      version: zone.version,
      clientCount: clientsInPerimeter(clients, perimeter),
      upcomingCount: upcoming.filter((occurrence) => interventions.find((item) => item.id === occurrence.interventionId)?.sectorId === zone.id).length,
    }];
  });

  const cabinet = profile?.latitude != null && profile.longitude != null ? { lat: profile.latitude, lng: profile.longitude } : null;
  return { sectors, interventions, upcoming, past, clients, summaries: clientRows, cabinet, legacyTourCount };
}
