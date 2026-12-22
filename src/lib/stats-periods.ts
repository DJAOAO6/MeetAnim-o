import type { StatsFilters } from "@/data/stats";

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

export function resolveRange(filters: StatsFilters, now: Date): DayRange {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  switch (filters.period) {
    case "previous":
      return { from: month(y, m - 1), to: month(y, m) };
    case "3months":
      return { from: month(y, m - 2), to: month(y, m + 1) };
    case "6months":
      return { from: month(y, m - 5), to: month(y, m + 1) };
    case "year":
      return { from: month(y, 0), to: month(y + 1, 0) };
    case "previousYear":
      return { from: month(y - 1, 0), to: month(y, 0) };
    case "custom": {
      const from = parseDateOnly(filters.startDate) ?? month(y, m);
      const endDay = parseDateOnly(filters.endDate) ?? month(y, m + 1);
      const to = new Date(endDay.getTime() + DAY_MS);
      return to > from ? { from, to } : { from, to: new Date(from.getTime() + DAY_MS) };
    }
    case "current":
    default:
      return { from: month(y, m), to: month(y, m + 1) };
  }
}

/**
 * La période d'avant, à durée égale. Une période en cours ne se compare qu'à
 * la même date : du 1er au 22 décembre contre du 1er au 22 novembre, jamais
 * contre novembre entier, qui ferait toujours paraître le mois mauvais.
 */
export function previousRange(period: StatsFilters["period"], { from, to }: DayRange, now: Date): DayRange & { partial: boolean } {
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
