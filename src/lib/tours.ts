import "server-only";
import { parisDateId } from "@/lib/paris-time";
import { cache } from "react";
import type { ScopedPrismaClient } from "@/lib/db";
import { readDb } from "@/lib/organization";
import { getCurrentUser } from "@/lib/auth/dal";
import { formatFrenchDate } from "@/lib/format";
import { destinationPoint, projectToPercent } from "@/lib/geo";
import { estimateExpectedReturnTime, estimateTourRoute, type TourEstimate } from "@/lib/tour-estimate";
import { getBusinessProfile } from "@/lib/business-profile-actions";
import { findMatchingZone, minutesToTime, timeToMinutes, toLocalDateId } from "@/lib/booking-validation";
import { nextOccurrenceDateId } from "@/lib/tour-schedule";
import type { AnimalSpecies } from "@/data/species";
import type { City, Coordinates, MapClient, Tour, TourAppointment, Zone, ZoneSector } from "@/data/tours";
import type { PublicZone } from "@/data/public-booking";
import type { Tour as DbTour, TourStartType as DbTourStartType, TourStatus as DbTourStatus, Zone as DbZone } from "@/generated/prisma/client";

const statusLabel: Record<DbTourStatus, Tour["status"]> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
};

const startTypeLabel: Record<DbTourStartType, Tour["startType"]> = {
  CABINET: "Cabinet",
  CUSTOM: "Adresse personnalisée",
};

type DbTourWithZones = DbTour & { zones: DbZone[] };

// Zones, tournées et secteurs sont lus des deux côtés : par le praticien
// dans son espace, et par la page de réservation, qui annonce les jours de
// passage. D'où readDb() plutôt que currentDb() — voir src/lib/organization.ts.
export async function getZones(scoped?: ScopedPrismaClient): Promise<Zone[]> {
  const db = scoped ?? await readDb();
  const zones = await db.zone.findMany({ include: { cities: true }, orderBy: { name: "asc" } });

  return zones.map((zone): Zone => ({
    id: zone.id,
    name: zone.name,
    cities: zone.cities.map((city): City => ({ id: city.id, name: city.name, postalCode: city.postalCode })),
    sector: zoneSectorOf(zone),
  }));
}

/**
 * Secteur d'une ligne Zone, ou null. Les quatre colonnes ne valent que
 * ensemble : un centre sans rayon (ou l'inverse) ne décrit aucun secteur et
 * ne doit surtout pas en laisser croire un.
 */
function zoneSectorOf(zone: { centerLabel: string | null; centerLatitude: number | null; centerLongitude: number | null; radiusKm: number | null }): ZoneSector | null {
  if (zone.centerLatitude == null || zone.centerLongitude == null || zone.radiusKm == null) return null;
  return { label: zone.centerLabel ?? "", lat: zone.centerLatitude, lng: zone.centerLongitude, radiusKm: zone.radiusKm };
}

function zoneToPublicShape(zone: Zone): PublicZone {
  return { id: zone.id, name: zone.name, cities: zone.cities.map((c) => c.name), postalCodes: zone.cities.map((c) => c.postalCode), tourDays: [], sector: publicSectorOf(zone) };
}

/** Le libellé du centre reste interne : seul le cercle sort vers le public. */
function publicSectorOf(zone: Zone): { lat: number; lng: number; radiusKm: number } | null {
  return zone.sector ? { lat: zone.sector.lat, lng: zone.sector.lng, radiusKm: zone.sector.radiusKm } : null;
}

function formatConsultationHours(totalMinutes: number): string {
  if (totalMinutes <= 0) return "0h";
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours}h${String(minutes).padStart(2, "0")}` : `${hours}h`;
}

function formatTimeHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

type TourOccurrence = { appointmentCount: number; consultationHours: string; stops: TourAppointment[]; estimate: TourEstimate; expectedReturnTime: string | null; nextOccurrenceLabel: string | null };

const nextOccurrenceDateFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

function formatNextOccurrenceLabel(dateId: string): string {
  return nextOccurrenceDateFormatter.format(new Date(`${dateId}T12:00:00.000Z`));
}

/**
 * Arrêts réels d'une tournée à sa prochaine occurrence : rendez-vous à
 * domicile non annulés dont la ville/code postal correspond à la zone de la
 * tournée (AUDIT_COMPLET.md P2-25 — remplace TourAppointment, une table que
 * seul le script de seed pouvait peupler, jamais l'app réelle).
 */
async function computeTourOccurrence(db: ScopedPrismaClient, tour: DbTourWithZones, publicZones: PublicZone[], todayId: string, cabinetCoordinates: Coordinates | null): Promise<TourOccurrence> {
  const dateId = nextOccurrenceDateId({ day: tour.day, dateId: tour.dateId ?? undefined, recurrence: tour.recurrence as Tour["recurrence"] }, todayId);
  if (!dateId) return { appointmentCount: 0, consultationHours: "0h", stops: [], estimate: { distanceKm: null, durationMinutes: null, unlocatedStopCount: 0 }, expectedReturnTime: null, nextOccurrenceLabel: null };

  const appointments = await db.appointment.findMany({
    where: { date: new Date(`${dateId}T00:00:00.000Z`), mode: "DOMICILE", status: { not: "CANCELLED" } },
    orderBy: { start: "asc" },
    select: {
      id: true, start: true, duration: true, animalName: true, animalSpecies: true, serviceName: true, price: true, location: true, city: true, postalCode: true, clientName: true, latitude: true, longitude: true,
      clientId: true, animalId: true, completedAt: true, client: { select: { phone: true } },
    },
  });

  // Multi-zone (refonte formulaire) : un rendez-vous appartient à la
  // tournée si sa zone correspond à N'IMPORTE LAQUELLE des zones
  // sélectionnées — jamais seulement zoneId (relation historique, conservée
  // uniquement pour ne rien casser côté existant, voir tours-actions.ts).
  const tourZoneIds = new Set(tour.zones.length > 0 ? tour.zones.map((zone) => zone.id) : [tour.zoneId]);
  const matched = appointments.filter((a) => {
    // Les coordonnées comptent autant que la commune : un rendez-vous à une
    // adresse jamais listée peut tomber dans le secteur de la tournée.
    const coordinates = a.latitude != null && a.longitude != null ? { lat: a.latitude, lng: a.longitude } : null;
    const zoneId = findMatchingZone(publicZones, a.postalCode ?? undefined, a.city ?? undefined, coordinates)?.id;
    return zoneId != null && tourZoneIds.has(zoneId);
  });
  const totalMinutes = matched.reduce((sum, a) => sum + a.duration, 0);

  const stops: TourAppointment[] = matched.map((a) => {
    // Coordonnées réelles géocodées à la prise de rendez-vous à domicile —
    // jamais de valeur par défaut : un rendez-vous non localisé n'a pas de
    // position plutôt qu'une position fictive (prérequis 0.2).
    const coordinates = a.latitude != null && a.longitude != null ? { lat: a.latitude, lng: a.longitude } : null;
    return {
      id: a.id,
      time: a.start,
      endTime: minutesToTime(timeToMinutes(a.start) + a.duration),
      duration: a.duration,
      animalName: a.animalName,
      species: (a.animalSpecies as AnimalSpecies | null) ?? null,
      service: a.serviceName,
      price: a.price,
      city: a.city ?? "",
      address: a.location,
      clientName: a.clientName,
      clientId: a.clientId,
      animalId: a.animalId,
      phone: a.client?.phone ?? null,
      completedAt: a.completedAt ? formatTimeHHMM(a.completedAt) : null,
      position: coordinates ? projectToPercent(coordinates.lat, coordinates.lng) : null,
      coordinates,
    };
  });

  const estimate = estimateTourRoute(cabinetCoordinates, stops);
  const expectedReturnTime = estimateExpectedReturnTime(cabinetCoordinates, stops[stops.length - 1]);

  return { appointmentCount: stops.length, consultationHours: formatConsultationHours(totalMinutes), stops, estimate, expectedReturnTime, nextOccurrenceLabel: formatNextOccurrenceLabel(dateId) };
}

/**
 * Calculée une seule fois par requête (cache()) : getTours() et
 * getTourStops() en ont tous les deux besoin, inutile de relancer les
 * mêmes requêtes deux fois quand getToursPageData()/getDashboardOverviewData()
 * les appellent ensemble.
 */
const getTourOccurrences = cache(async (scoped?: ScopedPrismaClient): Promise<Map<string, TourOccurrence>> => {
  // Le cache est propre à chaque cabinet : `dbFor` renvoie toujours le même
  // client pour un espace donné, ce qui en fait une clé stable.
  const db = scoped ?? await readDb();
  const [rows, zones, businessProfile] = await Promise.all([db.tour.findMany({ include: { zones: true } }), getZones(scoped), getBusinessProfile(scoped)]);
  const publicZones = zones.map(zoneToPublicShape);
  const todayId = parisDateId();
  const cabinetCoordinates = businessProfile.latitude != null && businessProfile.longitude != null ? { lat: businessProfile.latitude, lng: businessProfile.longitude } : null;

  const occurrences = await Promise.all(rows.map((tour) => computeTourOccurrence(db, tour, publicZones, todayId, cabinetCoordinates)));
  return new Map(rows.map((tour, index) => [tour.id, occurrences[index]]));
});

/**
 * Dates annulées de chaque motif, depuis 90 jours et à venir.
 *
 * Chaque compte administrateur a ses propres journées générées : pour le
 * compte connecté, c'est la sienne qui décide (annulée → la tournée n'a pas
 * lieu dans son agenda). Sans compte (page publique) ou sans journée à lui,
 * la date n'est retirée que si toutes les journées de ce jour sont annulées.
 */
async function cancelledDatesByTour(db: ScopedPrismaClient, viewerId: string | null): Promise<Map<string, string[]>> {
  const since = new Date(`${parisDateId(new Date(), -90)}T00:00:00.000Z`);
  const rows = await db.tourRun.findMany({
    where: { templateId: { not: null }, date: { gte: since } },
    select: { templateId: true, userId: true, date: true, cancelledAt: true },
  });
  type Day = { templateId: string; dateId: string; active: boolean; cancelled: boolean; mine?: "active" | "cancelled" };
  const days = new Map<string, Day>();
  for (const row of rows) {
    const dateId = toLocalDateId(row.date);
    const key = `${row.templateId}|${dateId}`;
    const day = days.get(key) ?? { templateId: row.templateId!, dateId, active: false, cancelled: false };
    if (row.cancelledAt) day.cancelled = true; else day.active = true;
    if (viewerId && row.userId === viewerId && day.mine !== "active") day.mine = row.cancelledAt ? "cancelled" : "active";
    days.set(key, day);
  }
  const byTour = new Map<string, string[]>();
  for (const day of days.values()) {
    const hidden = day.mine ? day.mine === "cancelled" : day.cancelled && !day.active;
    if (hidden) byTour.set(day.templateId, [...(byTour.get(day.templateId) ?? []), day.dateId]);
  }
  return byTour;
}

export async function getTours(scoped?: ScopedPrismaClient): Promise<Tour[]> {
  const db = scoped ?? await readDb();
  const [rows, occurrences, cancelledDates] = await Promise.all([
    db.tour.findMany({ orderBy: { name: "asc" }, include: { zones: true } }),
    getTourOccurrences(scoped),
    cancelledDatesByTour(db, scoped ? null : (await getCurrentUser())?.id ?? null),
  ]);

  return rows.map((tour): Tour => {
    const occurrence = occurrences.get(tour.id);
    return {
      id: tour.id,
      name: tour.name,
      recurrence: tour.recurrence as Tour["recurrence"],
      day: tour.day,
      dateId: tour.dateId ?? undefined,
      dateLabel: tour.dateLabel,
      startTime: tour.startTime,
      endTime: tour.endTime,
      zoneId: tour.zoneId,
      zoneIds: tour.zones.length > 0 ? tour.zones.map((zone) => zone.id) : [tour.zoneId],
      status: statusLabel[tour.status],
      cancelledDates: [...(cancelledDates.get(tour.id) ?? []), ...(tour.skippedDates ?? [])],
      intervention: tour.zoneVersion != null ? { published: tour.published, exclusive: tour.policy === "EXCLUSIVE", recurrenceUntil: tour.recurrenceUntil } : undefined,
      appointmentCount: occurrence?.appointmentCount ?? 0,
      estimatedDistanceKm: occurrence?.estimate.distanceKm ?? null,
      estimatedDurationMinutes: occurrence?.estimate.durationMinutes ?? null,
      unlocatedStopCount: occurrence?.estimate.unlocatedStopCount ?? 0,
      expectedReturnTime: occurrence?.expectedReturnTime ?? null,
      nextOccurrenceLabel: occurrence?.nextOccurrenceLabel ?? null,
      consultationHours: occurrence?.consultationHours ?? "0h",
      startType: startTypeLabel[tour.startType],
      startAddress: tour.startAddress,
      startCoordinates: tour.startLatitude != null && tour.startLongitude != null ? { lat: tour.startLatitude, lng: tour.startLongitude } : null,
      maxStops: tour.maxStops,
      note: tour.note ?? "",
    };
  });
}

export async function getTourStops(): Promise<Record<string, TourAppointment[]>> {
  const occurrences = await getTourOccurrences();
  const grouped: Record<string, TourAppointment[]> = {};
  for (const [tourId, occurrence] of occurrences) grouped[tourId] = occurrence.stops;
  return grouped;
}

/**
 * Zones réellement configurées par le praticien (Tournées/Zones), pour la
 * page de réservation publique — AUDIT_COMPLET.md P2-22 : jusqu'ici les
 * zones affichées côté public étaient des données de démonstration figées
 * dans data/public-booking.ts, indépendantes de ce que le praticien
 * configure réellement dans le tableau de bord. tourDays n'est
 * qu'informatif (rassure le visiteur sur un passage régulier) : dérivé des
 * tournées actives associées à chaque zone, pas utilisé pour le calcul de
 * disponibilité. Le frais de déplacement par zone n'est plus porté ici
 * (contrairement aux anciennes données de démonstration) : il dépend de la
 * prestation choisie (ServiceSettings.zoneFees), calculé côté
 * booking-validation.ts.
 */
export async function getPublicZones(scoped?: ScopedPrismaClient): Promise<PublicZone[]> {
  const [zones, tours] = await Promise.all([getZones(scoped), getTours(scoped)]);

  return zones.map((zone) => ({
    id: zone.id,
    name: zone.name,
    cities: zone.cities.map((city) => city.name),
    postalCodes: zone.cities.map((city) => city.postalCode),
    tourDays: [...new Set(tours.filter((tour) => tour.zoneId === zone.id && tour.status === "Active").map((tour) => tour.day))],
    sector: publicSectorOf(zone),
  }));
}

/**
 * Rectangle englobant (approximation simple, sans PostGIS) autour d'un
 * centre — utilisé pour pré-filtrer côté SQL plutôt qu'après coup en
 * mémoire. Assez large par construction (voir `getMapClients`) pour ne
 * jamais couper un client réellement dans le secteur d'une tournée : le
 * filtrage fin (zone exacte, rayon exact) reste fait par l'appelant.
 */
function boundingBoxAround(center: { lat: number; lng: number }, radiusKm: number) {
  const north = destinationPoint(center, radiusKm, 0);
  const east = destinationPoint(center, radiusKm, 90);
  const south = destinationPoint(center, radiusKm, 180);
  const west = destinationPoint(center, radiusKm, 270);
  return { minLat: south.lat, maxLat: north.lat, minLng: west.lng, maxLng: east.lng };
}

/**
 * Sans argument : tous les clients (utilisé par /dashboard/carte, dont
 * c'est justement l'objet). Avec `near` : ne renvoie que les animaux dont
 * le client est géographiquement proche de ce point — utilisé par l'écran
 * de journée (phase 3 bis), qui n'a besoin que du secteur de la tournée,
 * jamais de la base entière. Le filtrage exact (zone/rayon réglable) reste
 * fait côté appelant sur ce sous-ensemble déjà réduit.
 */
export async function getMapClients(near?: { lat: number; lng: number; radiusKm: number }): Promise<MapClient[]> {
  const db = await readDb();
  const bbox = near ? boundingBoxAround(near, near.radiusKm) : null;

  const animals = await db.animal.findMany({
    // Clients archivés : jamais proposés pour une tournée.
    where: bbox
      ? {
          client: { archivedAt: null },
          OR: [
            // Coordonnées propres à la fiche client (géocodage manuel).
            { client: { latitude: { gte: bbox.minLat, lte: bbox.maxLat }, longitude: { gte: bbox.minLng, lte: bbox.maxLng } } },
            // Ou un rendez-vous à domicile géolocalisé dans le rectangle.
            { appointments: { some: { mode: "DOMICILE", latitude: { gte: bbox.minLat, lte: bbox.maxLat }, longitude: { gte: bbox.minLng, lte: bbox.maxLng } } } },
            // Client sans aucune coordonnée : conservé (listé à part côté
            // appelant comme "sans adresse localisée", jamais deviné).
            { client: { latitude: null }, appointments: { none: { mode: "DOMICILE", latitude: { not: null } } } },
          ],
        }
      : { client: { archivedAt: null } },
    include: {
      client: true,
      consultations: { orderBy: { date: "desc" }, take: 1 },
      reminders: { orderBy: { dueDate: "asc" }, take: 1 },
      // Dernier rendez-vous à domicile géolocalisé de l'animal : coordonnées
      // réelles à privilégier sur la table de villes en dur (prérequis 0.2).
      appointments: {
        where: { mode: "DOMICILE", latitude: { not: null }, longitude: { not: null } },
        orderBy: { date: "desc" },
        take: 1,
        select: { latitude: true, longitude: true },
      },
    },
    orderBy: { name: "asc" },
  });

  return animals.map((animal): MapClient => {
    const geocodedAppointment = animal.appointments[0];
    // Unification des tournées, phase 3 bis : plus de repli par ville
    // (coordinatesForCity, supprimée depuis, devinait une position, parfois
    // à des dizaines de km du vrai domicile) — priorité au dernier
    // rendez-vous à domicile géolocalisé, puis aux coordonnées de la fiche
    // client (Client.latitude/longitude, géocodées automatiquement à la
    // création/modification, ou via le bouton "localiser" en rattrapage),
    // sinon le client reste sans position plutôt que mal positionné.
    const coordinates = geocodedAppointment && geocodedAppointment.latitude != null && geocodedAppointment.longitude != null
      ? { lat: geocodedAppointment.latitude, lng: geocodedAppointment.longitude }
      : animal.client.latitude != null && animal.client.longitude != null
        ? { lat: animal.client.latitude, lng: animal.client.longitude }
        : null;
    const lastConsultation = animal.consultations[0]?.date;
    const reminder = animal.reminders[0];

    return {
      id: animal.id,
      clientId: animal.clientId,
      ownerName: `${animal.client.firstName} ${animal.client.lastName}`,
      animalName: animal.name,
      species: animal.species as AnimalSpecies,
      breed: animal.breed,
      city: animal.client.city,
      address: animal.client.address,
      lastConsultation: lastConsultation ? formatFrenchDate(lastConsultation) : "Aucune consultation",
      nextReminder: animal.reminderDate ? formatFrenchDate(animal.reminderDate) : "-",
      dueForReminder: reminder?.status === "DUE",
      avatar: animal.avatar,
      position: coordinates ? projectToPercent(coordinates.lat, coordinates.lng) : null,
      coordinates,
    };
  });
}

/**
 * Rendez-vous à domicile réels programmés dans les 7 prochains jours,
 * quelle que soit la tournée — historiquement utilisé par le bandeau de
 * statistiques de /dashboard/tournees, retiré depuis la refonte maître-
 * détail (le nouveau design n'a plus ce bandeau). Conservée : fonction
 * encore correcte, pourrait resservir pour un futur indicateur.
 */
export async function getWeeklyHomeAppointmentCount(): Promise<number> {
  const db = await readDb();
  const todayId = parisDateId();
  const today = new Date(`${todayId}T00:00:00.000Z`);
  const in7Days = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);

  return db.appointment.count({
    where: { mode: "DOMICILE", status: { not: "CANCELLED" }, date: { gte: today, lt: in7Days } },
  });
}

