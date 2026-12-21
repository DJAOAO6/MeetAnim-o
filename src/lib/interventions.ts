import { haversineDistanceKm, pointInGeometry, type TerritoryGeometry } from "@/lib/geo";
import { tourRunsOnDate } from "@/lib/tour-schedule";
import type { TourRecurrence } from "@/data/tours";

/**
 * Secteurs d'intervention : les règles qui décident si une adresse est dans
 * un secteur et ce qu'une intervention planifiée fait des créneaux d'une
 * journée.
 *
 * Volontairement sans base ni React : la carte, la page de réservation,
 * l'agenda et la vérification finale à l'envoi passent tous par ces
 * fonctions, pour qu'une adresse ne soit jamais « dans le secteur » à un
 * endroit et « dehors » à un autre.
 */

/** Rayon permis, en kilomètres, à vol d'oiseau. */
export const SECTOR_RADIUS_MIN_KM = 1;
export const SECTOR_RADIUS_MAX_KM = 150;

export type Point = { lat: number; lng: number };

/**
 * Périmètre d'un secteur. Le rayon se mesure à vol d'oiseau depuis le
 * centre ; une limite administrative est le contour officiel, simplifié et
 * recopié dans le secteur à l'enregistrement.
 */
export type SectorPerimeter =
  | { kind: "RADIUS"; label: string; center: Point; radiusKm: number }
  | { kind: "COMMUNE" | "DEPARTEMENT" | "REGION"; label: string; code: string; center: Point; geometry: TerritoryGeometry };

/**
 * L'adresse est-elle dans le périmètre ?
 *
 * Une adresse exactement sur le cercle est dedans (distance ≤ rayon). Pour
 * un contour, le test du lancer de rayon tranche les cas limites de façon
 * stable : le même point donne toujours la même réponse.
 */
export function pointInPerimeter(point: Point | null | undefined, perimeter: SectorPerimeter | null | undefined): boolean {
  if (!point || !perimeter || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return false;
  if (perimeter.kind === "RADIUS") return haversineDistanceKm(point, perimeter.center) <= perimeter.radiusKm + 1e-9;
  return pointInGeometry(point, perimeter.geometry);
}

/** Le périmètre tient-il debout ? Refuse ce qu'un formulaire trafiqué pourrait envoyer. */
export function perimeterProblem(perimeter: SectorPerimeter): string | null {
  const { lat, lng } = perimeter.center;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return "Le centre du secteur est invalide.";
  if (!perimeter.label.trim()) return "Choisissez un lieu pour le secteur.";
  if (perimeter.kind === "RADIUS") {
    if (!Number.isFinite(perimeter.radiusKm) || perimeter.radiusKm < SECTOR_RADIUS_MIN_KM || perimeter.radiusKm > SECTOR_RADIUS_MAX_KM) {
      return `Le rayon doit être compris entre ${SECTOR_RADIUS_MIN_KM} et ${SECTOR_RADIUS_MAX_KM} km.`;
    }
    return null;
  }
  if (!/^[0-9AB]{2,5}$/.test(perimeter.code)) return "Le code du territoire est invalide.";
  const geometry = perimeter.geometry as { type?: string; coordinates?: unknown } | null;
  if (!geometry || (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon") || !Array.isArray(geometry.coordinates) || geometry.coordinates.length === 0) {
    return "Le contour du territoire est indisponible. Utilisez un rayon à la place.";
  }
  return null;
}

export type InterventionPolicy = "PRIORITY" | "EXCLUSIVE";

/** Ce qu'il faut d'une intervention pour décider de ses créneaux. */
export type PlannedIntervention = {
  id: string;
  name: string;
  recurrence: TourRecurrence;
  /** Jour de la semaine (« Jeudi »). */
  day: string;
  /** Première occurrence, ou date unique (« 2027-01-14 »). */
  dateId: string | null;
  recurrenceUntil: string | null;
  skippedDates: string[];
  start: string;
  end: string;
  policy: InterventionPolicy;
  published: boolean;
  perimeter: SectorPerimeter | null;
};

/** L'intervention a-t-elle lieu ce jour-là ? Publiée ou non : c'est un fait de planning. */
export function interventionOccursOn(intervention: PlannedIntervention, dateId: string, weekday: string): boolean {
  if (intervention.recurrenceUntil && dateId > intervention.recurrenceUntil) return false;
  return tourRunsOnDate(
    { day: intervention.day, dateId: intervention.dateId ?? undefined, recurrence: intervention.recurrence, cancelledDates: intervention.skippedDates },
    dateId,
    weekday,
  );
}

type Interval = [number, number];

function minutesOf(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function merge(intervals: Interval[]): Interval[] {
  const sorted = intervals.filter(([start, end]) => end > start).sort((first, second) => first[0] - second[0]);
  const merged: Interval[] = [];
  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

function subtract(intervals: Interval[], [cutStart, cutEnd]: Interval): Interval[] {
  if (cutEnd <= cutStart) return intervals;
  return intervals.flatMap(([start, end]): Interval[] => {
    if (cutEnd <= start || cutStart >= end) return [[start, end]];
    const pieces: Interval[] = [];
    if (cutStart > start) pieces.push([start, cutStart]);
    if (cutEnd < end) pieces.push([cutEnd, end]);
    return pieces;
  });
}

export type InterventionDayInput = {
  /** Intervalles déjà calculés (horaires, ouvertures, fermetures). */
  intervals: { cabinet: Interval[]; home: Interval[] };
  /** Plages fermées ce jour-là pour le domicile : une fermeture l'emporte toujours. */
  homeClosures: Interval[];
  interventions: PlannedIntervention[];
  dateId: string;
  weekday: string;
  /**
   * Position de l'adresse du visiteur, si on la connaît. Inconnue : les
   * plages exclusives ne sont pas proposées, faute de pouvoir vérifier.
   */
  address: Point | null;
};

export type InterventionDayResult = {
  intervals: { cabinet: Interval[]; home: Interval[] };
  /** Interventions publiées du jour dont le secteur contient l'adresse. */
  nearby: PlannedIntervention[];
};

/**
 * Applique les interventions publiées d'une journée :
 *  - leur plage s'ouvre à domicile, même hors horaires habituels, sauf là où
 *    une fermeture tombe (décision du 2026-12-17) ;
 *  - le cabinet ferme sur cette plage : on ne peut pas être aux deux ;
 *  - une plage exclusive n'est proposée qu'aux adresses de son secteur.
 *
 * Une intervention n'est pas un rendez-vous : elle n'occupe rien. Les
 * rendez-vous déjà pris sont retirés ensuite, comme pour tout créneau.
 */
export function applyInterventions(input: InterventionDayInput): InterventionDayResult {
  const todays = input.interventions.filter((item) => item.published && interventionOccursOn(item, input.dateId, input.weekday));
  if (todays.length === 0) return { intervals: input.intervals, nearby: [] };

  let cabinet = input.intervals.cabinet;
  let home = input.intervals.home;
  const nearby: PlannedIntervention[] = [];

  for (const item of todays) {
    const window: Interval = [minutesOf(item.start), minutesOf(item.end)];
    cabinet = subtract(cabinet, window);
    let opened: Interval[] = [window];
    for (const closure of input.homeClosures) opened = subtract(opened, closure);
    home = merge([...home, ...opened]);
  }

  // Les exclusivités en dernier : une plage ouverte par une autre
  // intervention prioritaire ne rouvre pas une exclusivité qu'on ne peut
  // pas honorer.
  for (const item of todays) {
    const inside = pointInPerimeter(input.address, item.perimeter);
    if (inside) nearby.push(item);
    if (item.policy === "EXCLUSIVE" && !inside) home = subtract(home, [minutesOf(item.start), minutesOf(item.end)]);
  }

  return { intervals: { cabinet, home }, nearby };
}

/**
 * L'intervention que sert un créneau à domicile, pour une adresse donnée :
 * celle dont la plage contient tout le créneau et dont le secteur contient
 * l'adresse. Deux interventions qui se recouvrent sur la même adresse sont
 * un conflit de programmation : on ne choisit pas au hasard, on renvoie null.
 */
export function interventionForSlot(interventions: PlannedIntervention[], dateId: string, weekday: string, startMinutes: number, durationMinutes: number, address: Point | null): PlannedIntervention | null {
  const matches = interventions.filter((item) =>
    item.published
    && interventionOccursOn(item, dateId, weekday)
    && minutesOf(item.start) <= startMinutes
    && startMinutes + durationMinutes <= minutesOf(item.end)
    && pointInPerimeter(address, item.perimeter));
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Un rendez-vous à domicile saisi à la main tombe-t-il dans l'intervention du
 * jour ? Il commence dans la plage et son adresse est dans le secteur. Plus
 * souple qu'interventionForSlot : le professionnel a choisi l'heure lui-même.
 * La date est à vérifier par l'appelant (interventionOccursOn).
 */
export function visitInIntervention(intervention: Pick<PlannedIntervention, "start" | "end" | "perimeter">, start: string, address: Point | null): boolean {
  const at = minutesOf(start);
  return at >= minutesOf(intervention.start) && at < minutesOf(intervention.end) && pointInPerimeter(address, intervention.perimeter);
}

/**
 * Deux interventions du même jour se chevauchent-elles, ou se suivent-elles
 * sans la marge demandée pour changer de secteur ? Aucun temps de trajet
 * n'est inventé : c'est la marge choisie par le professionnel qui compte.
 */
export function interventionsClash(first: Pick<PlannedIntervention, "start" | "end">, second: Pick<PlannedIntervention, "start" | "end">, marginMinutes: number): "overlap" | "tight" | null {
  const [a, b] = minutesOf(first.start) <= minutesOf(second.start) ? [first, second] : [second, first];
  const gap = minutesOf(b.start) - minutesOf(a.end);
  if (gap < 0) return "overlap";
  if (gap < marginMinutes) return "tight";
  return null;
}

/**
 * Relit un périmètre enregistré (colonne JSON) sans lui faire confiance :
 * une valeur incomplète ou invalide donne null, jamais un secteur faux.
 */
export function parsePerimeter(value: unknown): SectorPerimeter | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const center = raw.center as Record<string, unknown> | undefined;
  if (!center || typeof center.lat !== "number" || typeof center.lng !== "number" || typeof raw.label !== "string") return null;
  const base = { label: raw.label, center: { lat: center.lat, lng: center.lng } };
  let perimeter: SectorPerimeter;
  if (raw.kind === "RADIUS" && typeof raw.radiusKm === "number") perimeter = { kind: "RADIUS", ...base, radiusKm: raw.radiusKm };
  else if ((raw.kind === "COMMUNE" || raw.kind === "DEPARTEMENT" || raw.kind === "REGION") && typeof raw.code === "string") {
    perimeter = { kind: raw.kind, ...base, code: raw.code, geometry: raw.geometry as TerritoryGeometry };
  } else return null;
  return perimeterProblem(perimeter) ? null : perimeter;
}
