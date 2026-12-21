import { parseDateIdToLocalNoon, toLocalDateId } from "@/lib/booking-validation";
import { interventionOccursOn, pointInPerimeter, type InterventionPolicy, type PlannedIntervention, type Point, type SectorPerimeter } from "@/lib/interventions";
import { weekdayLabelFor } from "@/lib/tour-schedule";
import type { AnimalSpecies, TourRecurrence } from "@/data/tours";
import type { MapClientSummary } from "@/data/map-clients";

/**
 * Secteurs d'intervention : ce que la page partage entre serveur et
 * navigateur. Sans base ni React.
 */

export type SectorView = {
  id: string;
  name: string;
  perimeter: SectorPerimeter;
  version: number;
  /** Clients localisés dans le périmètre. */
  clientCount: number;
  /** Interventions à venir programmées dans ce secteur. */
  upcomingCount: number;
};

export type InterventionView = {
  id: string;
  name: string;
  sectorId: string;
  /** Version du secteur au moment de la programmation. */
  sectorVersion: number;
  perimeter: SectorPerimeter;
  recurrence: TourRecurrence;
  day: string;
  dateId: string;
  recurrenceUntil: string | null;
  skippedDates: string[];
  start: string;
  end: string;
  policy: InterventionPolicy;
  published: boolean;
  note: string;
  /** Le centre est au-delà du secteur habituel du profil. */
  outsideUsualArea: boolean;
};

export type OccurrenceView = {
  interventionId: string;
  dateId: string;
  /** Rendez-vous confirmés (ou terminés) sur la plage. */
  confirmed: number;
  /** Demandes en attente sur la plage. */
  pending: number;
};

/**
 * Un emplacement de client sur la carte : son domicile (adresse de la fiche,
 * sinon dernier rendez-vous à domicile localisé), ou le lieu de vie d'un
 * animal. Même règle que la carte des clients.
 */
/** Un emplacement de client sur la carte ; `species` : l'animal mis en avant (silhouette, couleur), comme sur la carte clients. */
export type SectorMapClient = { id: string; clientId: string; name: string; detail: string; lat: number; lng: number; species?: AnimalSpecies | null };

/** Clients (et non emplacements) dans le périmètre. */
export function clientsInPerimeter(clients: SectorMapClient[], perimeter: SectorPerimeter | null): number {
  if (!perimeter) return 0;
  return new Set(clients.filter((client) => pointInPerimeter(client, perimeter)).map((client) => client.clientId)).size;
}

/** Clients distincts situés dans le périmètre, triés par nom. */
export function clientListInPerimeter(clients: SectorMapClient[], perimeter: SectorPerimeter | null): { clientId: string; name: string }[] {
  if (!perimeter) return [];
  const byId = new Map<string, string>();
  for (const client of clients) if (!byId.has(client.clientId) && pointInPerimeter(client, perimeter)) byId.set(client.clientId, client.name);
  return [...byId].map(([clientId, name]) => ({ clientId, name })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export type SectorsPageData = {
  sectors: SectorView[];
  interventions: InterventionView[];
  upcoming: OccurrenceView[];
  past: OccurrenceView[];
  clients: SectorMapClient[];
  /** Fiches des clients, pour la même fenêtre que la carte clients. */
  summaries: MapClientSummary[];
  cabinet: Point | null;
  /** Tournées d'avant la refonte, encore actives (gérées sur l'ancienne page). */
  legacyTourCount: number;
};

export const RECURRENCE_OPTIONS: TourRecurrence[] = ["Une seule fois", "Toutes les semaines", "Toutes les deux semaines", "Tous les mois"];

/** « Rayon de 15 km », « Commune de Barentin », « Département : Seine-Maritime ». */
export function perimeterSummary(perimeter: SectorPerimeter): string {
  switch (perimeter.kind) {
    case "RADIUS": return `Rayon de ${perimeter.radiusKm} km`;
    case "COMMUNE": return `Commune de ${perimeter.label}`;
    case "DEPARTEMENT": return `Département : ${perimeter.label}`;
    case "REGION": return `Région : ${perimeter.label}`;
  }
}

/** « 15 km autour d'Yvetot », « limites de la commune de Barentin ». */
export function perimeterSentence(perimeter: SectorPerimeter): string {
  switch (perimeter.kind) {
    case "RADIUS": return `${perimeter.radiusKm} km autour ${deLieu(perimeter.label)}`;
    case "COMMUNE": return `limites de la commune de ${perimeter.label}`;
    case "DEPARTEMENT": return `département : ${perimeter.label}`;
    case "REGION": return `région : ${perimeter.label}`;
  }
}

/** « de Rouen », « d'Yvetot ». */
export function deLieu(label: string): string {
  return /^[aeiouyhàâéèêîïôûAEIOUYHÀÂÉÈÊÎÏÔÛ]/.test(label) ? `d’${label}` : `de ${label}`;
}

export const policyLabel: Record<InterventionPolicy, string> = { PRIORITY: "Prioritaire", EXCLUSIVE: "Secteur exclusif" };

/** Ce que la règle change pour les clients, dans la fenêtre « Planifier » et sur la fiche. */
export const policyHint: Record<InterventionPolicy, string> = {
  PRIORITY: "Mis en avant pour les clients du secteur ; les autres peuvent aussi réserver.",
  EXCLUSIVE: "Seulement les consultations à domicile dans le secteur.",
};

/** « Tous les dimanches », « Un dimanche sur deux » ; rien pour une intervention unique. */
export function recurrenceSentence(item: Pick<InterventionView, "recurrence" | "day">): string | null {
  const day = item.day.toLowerCase();
  switch (item.recurrence) {
    case "Toutes les semaines": return `Tous les ${day}s`;
    case "Toutes les deux semaines": return `Un ${day} sur deux`;
    case "Tous les mois": return "Tous les mois";
    default: return null;
  }
}

/** Une entrée par intervention avec toutes ses dates, dans l'ordre de la première de la liste. */
export function groupByIntervention(occurrences: OccurrenceView[], interventions: InterventionView[]): { item: InterventionView; occurrences: OccurrenceView[] }[] {
  const byId = new Map(interventions.map((item) => [item.id, item]));
  const groups = new Map<string, { item: InterventionView; occurrences: OccurrenceView[] }>();
  for (const occurrence of occurrences) {
    const item = byId.get(occurrence.interventionId);
    if (!item) continue;
    const group = groups.get(item.id);
    if (group) group.occurrences.push(occurrence);
    else groups.set(item.id, { item, occurrences: [occurrence] });
  }
  return [...groups.values()];
}

/** « 09h00 ». */
export function hourLabel(value: string): string {
  return value.replace(":", "h");
}

/** « Jeu. 14 janv. » découpé pour la pastille de date. */
export function dateParts(dateId: string): { weekday: string; day: string; month: string } {
  const date = parseDateIdToLocalNoon(dateId);
  return {
    weekday: new Intl.DateTimeFormat("fr-FR", { weekday: "short" }).format(date).replace(/^./, (c) => c.toUpperCase()),
    day: String(date.getDate()),
    month: new Intl.DateTimeFormat("fr-FR", { month: "short" }).format(date),
  };
}

/** « Jeudi 14 janvier 2027 ». */
export function longDateLabel(dateId: string, withYear = true): string {
  const text = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}) }).format(parseDateIdToLocalNoon(dateId));
  return text.replace(/^./, (c) => c.toUpperCase());
}

export function addDays(dateId: string, days: number): string {
  const date = parseDateIdToLocalNoon(dateId);
  date.setDate(date.getDate() + days);
  return toLocalDateId(date);
}

export function toPlanned(view: InterventionView): PlannedIntervention {
  return {
    id: view.id,
    name: view.name,
    recurrence: view.recurrence,
    day: view.day,
    dateId: view.dateId,
    recurrenceUntil: view.recurrenceUntil,
    skippedDates: view.skippedDates,
    start: view.start,
    end: view.end,
    policy: view.policy,
    published: view.published,
    perimeter: view.perimeter,
  };
}

/** Dates où l'intervention a lieu, de `from` à `to` inclus. */
export function occurrencesBetween(intervention: PlannedIntervention, from: string, to: string): string[] {
  const dates: string[] = [];
  if (intervention.dateId && intervention.recurrence === "Une seule fois") {
    return intervention.dateId >= from && intervention.dateId <= to && !intervention.skippedDates.includes(intervention.dateId) ? [intervention.dateId] : [];
  }
  for (let dateId = from; dateId <= to; dateId = addDays(dateId, 1)) {
    if (interventionOccursOn(intervention, dateId, weekdayLabelFor(parseDateIdToLocalNoon(dateId)))) dates.push(dateId);
  }
  return dates;
}

export function minutesOf(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

/** Plages préréglées du formulaire. */
export const TIME_PRESETS = {
  day: { label: "Journée", start: "09:00", end: "17:00" },
  morning: { label: "Matin", start: "08:30", end: "12:00" },
  afternoon: { label: "Après-midi", start: "13:30", end: "17:30" },
} as const;
