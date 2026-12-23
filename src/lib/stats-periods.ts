import type { StatsFilters, StatsPeriod } from "@/data/stats";

/**
 * Bornes des statistiques, fin exclue, en jours UTC (les dates de rendez-vous
 * sont enregistrées ainsi). Séparé des requêtes pour être vérifié sans base.
 */
export type DayRange = { from: Date; to: Date };

const DAY_MS = 86_400_000;
const month = (year: number, index: number) => new Date(Date.UTC(year, index, 1));

function parseDateOnly(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const SHORT_MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Mois enregistré (YYYY-MM) d'une date, en UTC comme les rendez-vous. */
export const monthId = (date: Date) => date.toISOString().slice(0, 7);

/** « Décembre 2026 » pour 2026-12. */
export function monthName(id: string): string {
  return `${capitalize(MONTHS[Number(id.slice(5)) - 1])} ${id.slice(0, 4)}`;
}

function anchorOf(filters: Pick<StatsFilters, "anchor">, now: Date): { y: number; m: number } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(filters.anchor ?? "");
  return match ? { y: Number(match[1]), m: Number(match[2]) - 1 } : { y: now.getUTCFullYear(), m: now.getUTCMonth() };
}

export function resolveRange(filters: StatsFilters, now: Date): DayRange {
  if (filters.period === "custom") {
    const from = parseDateOnly(filters.startDate) ?? month(now.getUTCFullYear(), now.getUTCMonth());
    const endDay = parseDateOnly(filters.endDate) ?? month(now.getUTCFullYear(), now.getUTCMonth() + 1);
    const to = new Date(endDay.getTime() + DAY_MS);
    return to > from ? { from, to } : { from, to: new Date(from.getTime() + DAY_MS) };
  }
  const { y, m } = anchorOf(filters, now);
  if (filters.period === "year") return { from: month(y, 0), to: month(y + 1, 0) };
  if (filters.period === "quarter") return { from: month(y, m - (m % 3)), to: month(y, m - (m % 3) + 3) };
  return { from: month(y, m), to: month(y, m + 1) };
}

const UNIT_MONTHS = { month: 1, quarter: 3, year: 12 } as const;

/** Le mois repère de la période voisine, ou `null` quand elle n'a pas encore commencé. */
export function shiftAnchor(filters: StatsFilters, direction: -1 | 1, currentMonth: string): string | null {
  if (filters.period === "custom") return null;
  const start = resolveRange(filters, new Date(`${currentMonth}-01T00:00:00Z`)).from;
  const next = monthId(month(start.getUTCFullYear(), start.getUTCMonth() + direction * UNIT_MONTHS[filters.period]));
  if (next > currentMonth) return null;
  // La période en cours s'ouvre sur le mois en cours : revenir « Par mois » y ramène.
  const range = resolveRange({ ...filters, anchor: next }, start);
  return monthId(range.from) <= currentMonth && currentMonth < monthId(range.to) ? currentMonth : next;
}

/** Ce que dit la barre de période : « Décembre 2026 », « Oct. à déc. 2026 », « 2026 ». */
export function periodLabel(filters: StatsFilters, now: Date): string {
  const { from, to } = resolveRange(filters, now);
  const last = new Date(to.getTime() - DAY_MS);
  if (filters.period === "year") return String(from.getUTCFullYear());
  if (filters.period === "quarter") return `${capitalize(SHORT_MONTHS[from.getUTCMonth()])} à ${SHORT_MONTHS[last.getUTCMonth()]} ${from.getUTCFullYear()}`;
  if (filters.period === "month") return monthName(monthId(from));
  const day = (date: Date, year: boolean) => `${date.getUTCDate()} ${SHORT_MONTHS[date.getUTCMonth()]}${year ? ` ${date.getUTCFullYear()}` : ""}`;
  return `${day(from, from.getUTCFullYear() !== last.getUTCFullYear())} au ${day(last, true)}`;
}

/** La même période, dans une phrase : « en décembre », « en 2026 ». */
export function periodWords(filters: StatsFilters, now: Date): string {
  const { from } = resolveRange(filters, now);
  if (filters.period === "month") return `en ${MONTHS[from.getUTCMonth()]}`;
  if (filters.period === "year") return `en ${from.getUTCFullYear()}`;
  return filters.period === "quarter" ? "sur ce trimestre" : "entre ces dates";
}

/** À quoi se compare la période : « par rapport au 23 novembre », « par rapport à 2025 ». */
export function comparisonWords(period: StatsPeriod, previous: DayRange & { partial: boolean }): string {
  if (period === "custom") return "par rapport aux jours d’avant";
  const last = new Date(previous.to.getTime() - DAY_MS);
  if (previous.partial) return `par rapport au ${last.getUTCDate() === 1 ? "1er" : last.getUTCDate()} ${MONTHS[last.getUTCMonth()]}${period === "year" ? ` ${last.getUTCFullYear()}` : ""}`;
  if (period === "month") return `par rapport à ${MONTHS[previous.from.getUTCMonth()]}`;
  return period === "year" ? `par rapport à ${previous.from.getUTCFullYear()}` : "par rapport au trimestre d’avant";
}

/**
 * Les douze mois des graphiques : l'année entière quand on affiche une année,
 * sinon les douze derniers, jamais au-delà du mois en cours.
 */
export function chartMonths(filters: StatsFilters, now: Date): string[] {
  const { from, to } = resolveRange(filters, now);
  const last = new Date(to.getTime() - DAY_MS);
  const current = month(now.getUTCFullYear(), now.getUTCMonth());
  const end = filters.period === "year" ? month(from.getUTCFullYear(), 11) : new Date(Math.min(month(last.getUTCFullYear(), last.getUTCMonth()).getTime(), current.getTime()));
  return Array.from({ length: 12 }, (_, index) => monthId(month(end.getUTCFullYear(), end.getUTCMonth() - 11 + index)));
}

/** « 12 jours », « 5 semaines », « 5 mois » : un délai moyen, arrondi comme on le dirait. */
export function delayWords(days: number): string {
  const count = (value: number, unit: string) => `${value} ${unit}${value > 1 && unit !== "mois" ? "s" : ""}`;
  if (days < 14) return count(Math.max(1, Math.round(days)), "jour");
  if (days < 60) return count(Math.round(days / 7), "semaine");
  return count(Math.round(days / 30.44), "mois");
}

/**
 * L'écart moyen entre deux visites, en jours : la moyenne de chacun, puis la
 * moyenne de tous. Deux animaux vus le même jour ne font qu'une visite, sinon
 * une famille à deux chiens paraîtrait revenir tous les zéro jours.
 */
export function averageGapDays(visits: Iterable<Date[]>): number | null {
  const averages: number[] = [];
  for (const dates of visits) {
    const days = [...new Set(dates.map((date) => Math.floor(date.getTime() / DAY_MS)))].sort((a, b) => a - b);
    if (days.length > 1) averages.push((days[days.length - 1] - days[0]) / (days.length - 1));
  }
  return averages.length > 0 ? averages.reduce((sum, value) => sum + value, 0) / averages.length : null;
}

/** Haut d'échelle rond, dont la moitié tombe sur un nombre entier. */
export function niceMax(value: number): number {
  for (let power = 1; ; power *= 10) {
    for (const step of power === 1 ? [2, 4, 6, 8, 10] : [2, 4, 5, 6, 8, 10]) if (step * power >= value) return step * power;
  }
}

/**
 * La période d'avant, à durée égale. Une période en cours ne se compare qu'à
 * la même date : du 1er au 22 décembre contre du 1er au 22 novembre, jamais
 * contre novembre entier, qui ferait toujours paraître le mois mauvais.
 */
export function previousRange(period: StatsPeriod, { from, to }: DayRange, now: Date): DayRange & { partial: boolean } {
  const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const partial = from < tomorrow && tomorrow < to;
  const end = partial ? tomorrow : to;
  if (period === "custom") return { from: new Date(from.getTime() - (end.getTime() - from.getTime())), to: from, partial };
  const months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  const shift = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, date.getUTCDate()));
  // Le 31 n'existe pas partout : jamais au-delà du début de la période affichée.
  return { from: shift(from), to: new Date(Math.min(shift(end).getTime(), from.getTime())), partial };
}

export function ageBucket(birthDate: Date | null, now: Date): string {
  if (!birthDate) return "Non renseigné";
  // En années révolues, comme on dit un âge : 2 ans et 11 mois, c'est 2 ans.
  const years = Math.floor((now.getTime() - birthDate.getTime()) / (365.25 * DAY_MS));
  if (years <= 2) return "0 à 2 ans";
  if (years <= 5) return "3 à 5 ans";
  if (years <= 9) return "6 à 9 ans";
  return "10 ans et plus";
}
