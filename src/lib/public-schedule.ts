"use server";

import { getAvailability } from "@/lib/business-profile-actions";
import { getDayAvailability } from "@/lib/availability";
import type { BookingDate } from "@/data/public-booking";
import { dbForSlug, moduleOpenFor } from "@/lib/organization";
import { getPlannedInterventions } from "@/lib/interventions-data";
import { pointInPerimeter, type Point } from "@/lib/interventions";
import { parisDateId } from "@/lib/paris-time";
import {
  BOOKING_WINDOW_DAYS,
  formatBookingDateLabels,
  generateCandidateStarts,
  parseDateIdToLocalNoon,
  PRACTITIONER_TIME_ZONE,
  toLocalDateId,
  todayIdInTimeZone,
} from "@/lib/booking-validation";

/**
 * Premier jour de la fenêtre de réservation (demain, au fuseau du
 * praticien), sous forme d'identifiant YYYY-MM-DD.
 */
export async function getBookingWindowStartId(): Promise<string> {
  const todayId = todayIdInTimeZone(PRACTITIONER_TIME_ZONE);
  const tomorrow = parseDateIdToLocalNoon(todayId);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return toLocalDateId(tomorrow);
}

export type PublicSchedule = {
  dates: BookingDate[];
  // Bornes de la fenêtre de réservation ("YYYY-MM-DD") : le calendrier
  // (CalendarMonth) en a besoin pour désactiver la navigation mois
  // précédent/suivant une fois sorti de la fenêtre, y compris pour un mois
  // qui n'a aucune date avec créneaux (donc absent de `dates`) mais reste
  // partiellement dans la fenêtre.
  windowStartId: string;
  windowEndId: string;
};

/**
 * Génère les dates et créneaux réellement réservables pour un mode et une
 * durée de prestation donnés, à partir des vraies disponibilités du
 * praticien (horaires habituels, vacances, fermetures exceptionnelles —
 * src/lib/availability.ts, alimentée par le profil métier en base). Une
 * date n'apparaît que si au moins un horaire de départ permet à la
 * prestation entière de tenir dans une plage ouverte pour ce mode.
 */
export async function getPublicScheduleAction(slug: string, mode: "cabinet" | "home", durationMinutes: number, address?: Point | null): Promise<PublicSchedule> {
  // Le cabinet est celui du lien suivi par le visiteur : jamais un
  // identifiant qu'il aurait pu fournir, qui désignerait peut-être le cabinet
  // d'un autre professionnel.
  const db = await dbForSlug(slug);
  if (!db) return { dates: [], windowStartId: "", windowEndId: "" };
  const availability = await getAvailability(db);
  const startId = await getBookingWindowStartId();
  // Secteurs d'intervention publiés : ils ouvrent le domicile sur leur plage
  // et ferment le cabinet. Une plage exclusive n'est proposée qu'à une
  // adresse de son secteur ; sans adresse, elle ne l'est pas.
  const interventions = (await moduleOpenFor(db, "TOURS")) ? await getPlannedInterventions(db, { publishedOnly: true }) : [];
  const point = address && Number.isFinite(address.lat) && Number.isFinite(address.lng) && Math.abs(address.lat) <= 90 && Math.abs(address.lng) <= 180
    ? { lat: address.lat, lng: address.lng }
    : null;
  const sectors = { interventions, address: point };
  const cursor = parseDateIdToLocalNoon(startId);

  const dates: BookingDate[] = [];
  for (let offset = 0; offset < BOOKING_WINDOW_DAYS; offset++) {
    const { open, intervals, nearby } = getDayAvailability(cursor, availability, sectors);
    if (open) {
      const slots = generateCandidateStarts(intervals, mode, durationMinutes, availability.slotInterval, availability.breakAfterAppointment);
      if (slots.length > 0) {
        const dateId = toLocalDateId(cursor);
        const isNearby = mode === "home" && (nearby?.length ?? 0) > 0;
        dates.push({ id: dateId, ...formatBookingDateLabels(dateId), slots, ...(isNearby ? { nearby: true as const } : {}) });
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  const windowEnd = parseDateIdToLocalNoon(startId);
  windowEnd.setDate(windowEnd.getDate() + BOOKING_WINDOW_DAYS - 1);

  return { dates, windowStartId: startId, windowEndId: toLocalDateId(windowEnd) };
}

/**
 * L'adresse est-elle dans le secteur d'une intervention publiée à venir ?
 * Alors le professionnel a prévu de s'y déplacer : l'avertissement « au-delà
 * du secteur habituel » n'a plus lieu d'être. Ne dit rien d'autre (ni quel
 * secteur, ni quand) : la page connaît déjà les dates par le calendrier.
 */
export async function isAddressInPublishedSectorAction(slug: string, address: Point | null): Promise<boolean> {
  const db = await dbForSlug(slug);
  if (!db || !address || !Number.isFinite(address.lat) || !Number.isFinite(address.lng) || Math.abs(address.lat) > 90 || Math.abs(address.lng) > 180) return false;
  if (!(await moduleOpenFor(db, "TOURS"))) return false;
  const today = parisDateId();
  const point = { lat: address.lat, lng: address.lng };
  return (await getPlannedInterventions(db, { publishedOnly: true })).some((item) =>
    (item.recurrence === "Une seule fois" ? (item.dateId ?? "") >= today : !item.recurrenceUntil || item.recurrenceUntil >= today)
    && pointInPerimeter(point, item.perimeter));
}
