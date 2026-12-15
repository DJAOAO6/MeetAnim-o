import type { AvailabilitySettings } from "@/data/settings";

export type PublicHoursRow = { label: string; hours: string | null };

/**
 * Formate les disponibilités du praticien (AvailabilitySettings.days —
 * façonnées pour le calcul de créneaux réservables, pas pour l'affichage)
 * en lignes "Horaires" lisibles pour la page publique. `hours: null` = jour
 * fermé (aucun créneau actif, cabinet ou domicile). Un jour à créneaux
 * discontinus (pause déjeuner) affiche plusieurs plages séparées par une
 * virgule plutôt que la plus grande étendue, pour ne jamais laisser croire
 * à une continuité qui n'existe pas.
 */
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

export function formatPublicOpeningHours(availability: AvailabilitySettings): PublicHoursRow[] {
  return availability.days.map((day) => {
    if (!day.enabled || day.slots.length === 0) return { label: day.label, hours: null };
    const ranges = [...day.slots]
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((slot) => `${slot.start} – ${slot.end}`);
    return { label: day.label, hours: ranges.join(", ") };
  });
}
