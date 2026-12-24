import type { AvailabilitySettings } from "@/data/settings";
import { mergeIntervals, type MinuteInterval } from "@/lib/availability";
import { minutesToTime, timeToMinutes } from "@/lib/booking-validation";

export type PublicHoursRow = { label: string; hours: string | null };

/** Une journée de la page publique : les deux lieux confondus, puis chacun. */
export type PublicDayHours = PublicHoursRow & { cabinet: string | null; home: string | null };

export type GroupedHoursRow = { days: string; hours: string };

/** « 09:00 » → « 9 h », « 09:30 » → « 9 h 30 ». */
function hourLabel(time: string): string {
  const [hours, minutes] = time.split(":");
  return minutes === "00" ? `${Number(hours)} h` : `${Number(hours)} h ${minutes}`;
}

/**
 * Horaires de la page publique, regroupés : les jours ouverts qui se suivent
 * avec les mêmes horaires tiennent sur une ligne (« Lundi au samedi » ·
 * « 9 h – 20 h »). Deux jours : « Lundi et mardi » ; un seul : « Mercredi ».
 * Les pauses restent visibles ; les jours fermés ne sont pas listés.
 */
export function groupOpeningHours(rows: PublicHoursRow[]): GroupedHoursRow[] {
  const groups: Array<{ labels: string[]; hours: string }> = [];
  let previousOpen = false;
  for (const row of rows) {
    const last = groups.at(-1);
    if (row.hours && previousOpen && last && last.hours === row.hours) last.labels.push(row.label);
    else if (row.hours) groups.push({ labels: [row.label], hours: row.hours });
    previousOpen = Boolean(row.hours);
  }
  return groups.map(({ labels, hours }) => {
    const first = labels[0];
    const lastDay = labels.at(-1)!.toLocaleLowerCase("fr-FR");
    const days = labels.length === 1 ? first : labels.length === 2 ? `${first} et ${lastDay}` : `${first} au ${lastDay}`;
    return { days, hours: hours.replace(/\b(\d{1,2}):(\d{2})\b/g, (time) => hourLabel(time)) };
  });
}

/** Les lieux réellement proposés : mode d'exercice et fermeture immédiate compris. */
export type OfferedPlaces = { cabinet: boolean; home: boolean };

function rangesLabel(slots: { start: string; end: string }[]): string | null {
  const merged = mergeIntervals(slots.map((slot): MinuteInterval => [timeToMinutes(slot.start), timeToMinutes(slot.end)]));
  return merged.length > 0 ? merged.map(([start, end]) => `${minutesToTime(start)} – ${minutesToTime(end)}`).join(", ") : null;
}

/**
 * Formate les disponibilités du praticien (AvailabilitySettings.days —
 * façonnées pour le calcul de créneaux réservables, pas pour l'affichage)
 * en lignes "Horaires" lisibles pour la page publique, au cabinet, à
 * domicile, et les deux confondus (`hours`). `null` = fermé. Les plages qui
 * se chevauchent sont fusionnées ; une pause déjeuner reste visible.
 */
export function formatPublicOpeningHours(availability: Pick<AvailabilitySettings, "days">, offered: OfferedPlaces = { cabinet: true, home: true }): PublicDayHours[] {
  return availability.days.map((day) => {
    const slots = day.enabled ? day.slots : [];
    const cabinet = offered.cabinet ? slots.filter((slot) => slot.cabinet) : [];
    const home = offered.home ? slots.filter((slot) => slot.home) : [];
    return { label: day.label, hours: rangesLabel([...cabinet, ...home]), cabinet: rangesLabel(cabinet), home: rangesLabel(home) };
  });
}

export type HoursPlace = "cabinet" | "home";

/**
 * Horaires à montrer, avec le ou les lieux qu'ils concernent (dessinés en
 * icônes) : cabinet et domicile séparés seulement quand ils diffèrent.
 */
export function openingHoursByPlace(rows: PublicDayHours[]): { places: HoursPlace[]; rows: GroupedHoursRow[] }[] {
  const cabinet = groupOpeningHours(rows.map((row) => ({ label: row.label, hours: row.cabinet })));
  const home = groupOpeningHours(rows.map((row) => ({ label: row.label, hours: row.home })));
  const same = rows.every((row) => row.cabinet === row.home);
  if (same || cabinet.length === 0 || home.length === 0) {
    const all = groupOpeningHours(rows);
    return all.length > 0 ? [{ places: [...(cabinet.length > 0 ? ["cabinet" as const] : []), ...(home.length > 0 ? ["home" as const] : [])], rows: all }] : [];
  }
  return [{ places: ["cabinet"], rows: cabinet }, { places: ["home"], rows: home }];
}
