import "server-only";
import { currentDb } from "@/lib/organization";
import { getPublicZones } from "@/lib/tours";
import { getBusinessProfile } from "@/lib/business-profile-actions";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";
import { findMatchingZone } from "@/lib/booking-validation";
import { firstVisits, realizedConditions } from "@/lib/new-clients";
import { ageBucket, averageGapDays, chartMonths, comparisonWords, previousRange, resolveRange, type DayRange } from "@/lib/stats-periods";
import { animalSpeciesList, type AnimalSpecies } from "@/data/species";
import type { LabelledCount, StatsData, StatsFilters, StatsSpeciesLabel } from "@/data/stats";
import type { Prisma } from "@/generated/prisma/client";

const DAY_MS = 86_400_000;
const AGE_ORDER = ["0 à 2 ans", "3 à 5 ans", "6 à 9 ans", "10 ans et plus", "Non renseigné"];

const sum = <T,>(items: T[], value: (item: T) => number) => items.reduce((total, item) => total + value(item), 0);

function groupBy<T, K>(items: T[], key: (item: T) => K | null): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const id = key(item);
    if (id == null) continue;
    const group = groups.get(id);
    if (group) group.push(item);
    else groups.set(id, [item]);
  }
  return groups;
}

/** Les plus fréquents d'abord ; ce qui dépasse la liste est réuni, le total reste juste. */
function ranked(labels: string[], limit: number, rest: string): LabelledCount[] {
  // « rouen » et « Rouen » sont la même commune : la première écriture sert de nom.
  const counts = [...groupBy(labels, (label) => label.toLocaleLowerCase("fr-FR")).values()]
    .map((group) => ({ label: group[0], value: group.length }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "fr"));
  if (counts.length <= limit) return counts;
  return [...counts.slice(0, limit - 1), { label: rest, value: sum(counts.slice(limit - 1), (item) => item.value), rest: true }];
}

/**
 * De vrais chiffres, à partir des rendez-vous (une séance tenue : voir
 * realizedConditions) plutôt que de Consultation, qui n'est pas créée pour
 * tout l'historique.
 */
export async function getStatsData(filters: StatsFilters, options: { reminders: boolean }): Promise<StatsData> {
  const db = await currentDb();
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const range = resolveRange(filters, now);
  const previous = previousRange(filters.period, range, now);
  const monthIds = chartMonths(filters, now);
  const chartFrom = new Date(`${monthIds[0]}-01T00:00:00Z`);
  const lastMonth = new Date(`${monthIds[11]}-01T00:00:00Z`);
  const chartTo = new Date(Date.UTC(lastMonth.getUTCFullYear(), lastMonth.getUTCMonth() + 1, 1));

  const service = filters.serviceId !== "all"
    ? await db.service.findUnique({ where: { id: filters.serviceId }, select: { name: true } })
    : null;
  const species: AnimalSpecies | undefined = animalSpeciesList.find((item) => item === filters.species);
  const place = filters.place === "DOMICILE" || filters.place === "CABINET" ? filters.place : undefined;
  const scope: Prisma.AppointmentWhereInput = {
    ...(service ? { serviceName: service.name } : {}),
    ...(species ? { animal: { species } } : {}),
    ...(place ? { mode: place } : {}),
  };
  const realized = realizedConditions(now);
  const yearAgo = new Date(Date.UTC(today.getUTCFullYear() - 1, today.getUTCMonth(), today.getUTCDate()));

  const [rows, history, lastVisits, planned, reminders, { practiceMode }] = await Promise.all([
    // Une seule lecture couvre la période, la précédente et les douze mois du graphique.
    db.appointment.findMany({
      where: {
        ...scope,
        status: { in: ["CONFIRMED", "COMPLETED", "CANCELLED"] },
        date: {
          gte: new Date(Math.min(range.from.getTime(), previous.from.getTime(), chartFrom.getTime())),
          lt: new Date(Math.max(range.to.getTime(), chartTo.getTime())),
        },
      },
      select: { date: true, start: true, duration: true, mode: true, price: true, status: true, serviceName: true, animalId: true, clientId: true, postalCode: true, city: true, latitude: true, longitude: true },
    }),
    db.appointment.findMany({ where: { ...scope, OR: realized }, select: { clientId: true, animalId: true, date: true, animal: { select: { species: true } } } }),
    db.appointment.groupBy({ by: ["animalId"], where: { animalId: { not: null }, ...(species ? { animal: { species } } : {}), OR: realized }, _max: { date: true } }),
    db.appointment.findMany({ where: { animalId: { not: null }, status: { in: ["PENDING", "CONFIRMED"] }, date: { gte: today } }, select: { animalId: true } }),
    options.reminders
      ? db.reminder.findMany({ where: { updatedAt: { gte: range.from, lt: range.to }, status: { in: ["SENT", "BOOKED"] }, ...(species ? { animal: { species } } : {}) }, select: { status: true } })
      : null,
    getBusinessProfile(),
  ]);

  // Même règle que realizedConditions, sur les lignes déjà lues.
  const held = rows.filter((row) => row.status === "COMPLETED" || (row.status === "CONFIRMED" && row.date < today));
  const coming = rows.filter((row) => row.status === "CONFIRMED" && row.date >= today);
  const within = <T extends { date: Date }>(items: T[], { from, to }: DayRange) => items.filter((item) => item.date >= from && item.date < to);
  const done = within(held, range);
  const upcoming = within(coming, range);
  const revenue = sum(done, (row) => row.price);
  const previousRevenue = sum(within(held, previous), (row) => row.price);

  const clientIds = [...new Set(held.map((row) => row.clientId).filter((id): id is string => id != null))];
  const seenIds = new Set(done.map((row) => row.clientId).filter((id): id is string => id != null));
  const animalIds = [...new Set(done.map((row) => row.animalId).filter((id): id is string => id != null))];
  const busy = new Set(planned.map((row) => row.animalId));
  const overdue = lastVisits
    .flatMap((row) => row.animalId && row._max.date && row._max.date < yearAgo && !busy.has(row.animalId) ? [{ id: row.animalId, date: row._max.date }] : [])
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  const [firstVisit, seenClients, animals, overdueAnimals, zones] = await Promise.all([
    clientIds.length > 0 ? firstVisits(db, now, clientIds) : new Map<string, Date>(),
    seenIds.size > 0 ? db.client.findMany({ where: { id: { in: [...seenIds] } }, select: { city: true } }) : [],
    animalIds.length > 0 ? db.animal.findMany({ where: { id: { in: animalIds } }, select: { species: true, breed: true, birthDate: true } }) : [],
    overdue.length > 0 ? db.animal.findMany({ where: { id: { in: overdue.slice(0, 3).map((item) => item.id) } }, select: { id: true, name: true, species: true, clientId: true, client: { select: { firstName: true, lastName: true } } } }) : [],
    getPublicZones(),
  ]);

  /** Clients vus, et parmi eux ceux dont c'était la première séance. */
  function clientsOf(items: typeof held, { from, to }: DayRange) {
    const seen = new Set(within(items, { from, to }).map((row) => row.clientId).filter((id): id is string => id != null));
    const fresh = [...seen].filter((id) => { const first = firstVisit.get(id); return first !== undefined && first >= from && first < to; }).length;
    return { seen: seen.size, fresh };
  }

  const months = monthIds.map((id) => {
    const from = new Date(`${id}-01T00:00:00Z`);
    const bounds = { from, to: new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1)) };
    const monthDone = within(held, bounds);
    const monthComing = within(coming, bounds);
    const clients = clientsOf(held, bounds);
    return {
      id,
      shown: bounds.from < range.to && bounds.to > range.from,
      revenue: Math.round(sum(monthDone, (row) => row.price)),
      consultations: monthDone.length,
      upcomingRevenue: Math.round(sum(monthComing, (row) => row.price)),
      upcoming: monthComing.length,
      newClients: clients.fresh,
      knownClients: clients.seen - clients.fresh,
    };
  });

  // Lundi à samedi, 9 h à 18 h au moins : la grille ne change pas de forme
  // d'un mois à l'autre, et s'étend seulement s'il y a des séances au-delà.
  const slots = done.map((row) => ({ day: (row.date.getUTCDay() + 6) % 7, hour: Number(row.start.slice(0, 2)) })).filter((slot) => slot.hour >= 0 && slot.hour < 24);
  const firstHour = Math.min(9, ...slots.map((slot) => slot.hour));
  const lastHour = Math.max(18, ...slots.map((slot) => slot.hour));
  const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, index) => firstHour + index);
  const days = slots.some((slot) => slot.day === 6) ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5];
  const counts = days.map((day) => hours.map((hour) => slots.filter((slot) => slot.day === day && slot.hour === hour).length));

  const amounts = (items: typeof done) => ({ consultations: items.length, revenue: Math.round(sum(items, (row) => row.price)) });
  const services = [...groupBy(done, (row) => row.serviceName).entries()]
    .map(([label, items]) => ({ label, ...amounts(items), minutes: sum(items, (row) => row.duration) }))
    .sort((a, b) => b.revenue - a.revenue || b.consultations - a.consultations);
  if (services.length > 8) {
    const rest = services.splice(7);
    services.push({ label: "Autres prestations", consultations: sum(rest, (item) => item.consultations), revenue: sum(rest, (item) => item.revenue), minutes: sum(rest, (item) => item.minutes) });
  }

  // Un lieu par mode réellement pratiqué : « Cabinet : 0 séance » n'apprend
  // rien à qui n'a pas de cabinet. L'historique, lui, reste compté.
  const byPlace = groupBy(done, (row) => row.mode);
  const practised = { DOMICILE: visitsHomes(practiceMode), CABINET: hasCabinet(practiceMode) };
  const places = (["DOMICILE", "CABINET"] as const)
    .filter((mode) => (practised[mode] && (!place || place === mode)) || byPlace.has(mode))
    .map((mode) => ({ mode, ...amounts(byPlace.get(mode) ?? []) }));

  const zoneOf = (row: (typeof done)[number]) => findMatchingZone(
    zones,
    row.postalCode ?? undefined,
    row.city ?? undefined,
    row.latitude != null && row.longitude != null ? { lat: row.latitude, lng: row.longitude } : null,
  )?.name ?? "Hors secteur";
  const byZone = zones.length === 0 ? [] : [...groupBy(byPlace.get("DOMICILE") ?? [], zoneOf).entries()]
    .map(([label, items]) => ({ label, ...amounts(items) }))
    .sort((a, b) => b.revenue - a.revenue);

  const speciesGroups = groupBy(animals, (animal): StatsSpeciesLabel => animalSpeciesList.find((item) => item === animal.species) ?? "Autres espèces");
  const ages = groupBy(animals, (animal) => ageBucket(animal.birthDate, now));
  const animalsById = new Map(overdueAnimals.map((animal) => [animal.id, animal]));
  const clients = clientsOf(held, range);

  return {
    overview: {
      revenue: Math.round(revenue),
      variationPct: previousRevenue > 0 ? Math.round(((revenue - previousRevenue) / previousRevenue) * 100) : null,
      previousRevenue: Math.round(previousRevenue),
      comparedTo: comparisonWords(filters.period, previous),
      consultations: done.length,
      averagePrice: done.length > 0 ? Math.round(revenue / done.length) : null,
      minutes: sum(done, (row) => row.duration),
    },
    months,
    appointments: { done: done.length, upcoming: upcoming.length, cancelled: within(rows, range).filter((row) => row.status === "CANCELLED").length, upcomingRevenue: Math.round(sum(upcoming, (row) => row.price)) },
    schedule: { days, hours, counts },
    services,
    places,
    zones: byZone,
    clients: {
      seen: clients.seen,
      new: clients.fresh,
      previousNew: clientsOf(held, previous).fresh,
      returnDays: averageGapDays([...groupBy(history, (row) => row.clientId).values()].map((items) => items.map((item) => item.date))),
      cities: ranked(seenClients.map((client) => client.city.trim() || "Non renseignée"), 5, "Autres communes"),
    },
    reminders: reminders ? { sent: reminders.length, bookedAgain: reminders.filter((item) => item.status === "BOOKED").length } : null,
    overdue: {
      total: overdue.length,
      animals: overdue.slice(0, 3).flatMap((item) => {
        const animal = animalsById.get(item.id);
        return animal ? [{ id: animal.id, clientId: animal.clientId, name: animal.name, species: animal.species, clientName: `${animal.client.firstName} ${animal.client.lastName}`.trim(), months: Math.max(12, Math.floor((today.getTime() - item.date.getTime()) / DAY_MS / 30.44)) }] : [];
      }),
    },
    animals: {
      seen: animals.length,
      species: [...speciesGroups.entries()]
        .map(([label, items]) => ({ label, value: items.length, breeds: ranked(items.map((animal) => animal.breed.trim() || "Race non renseignée"), 6, "Autres races") }))
        .sort((a, b) => Number(a.label === "Autres espèces") - Number(b.label === "Autres espèces") || b.value - a.value),
      ages: AGE_ORDER.flatMap((label) => ages.has(label) ? [{ label, value: ages.get(label)!.length }] : []),
      rhythm: animalSpeciesList.flatMap((item) => {
        const visits = groupBy(history.filter((row) => row.animal?.species === item), (row) => row.animalId);
        const gap = averageGapDays([...visits.values()].map((list) => list.map((row) => row.date)));
        return gap == null ? [] : [{ species: item, days: gap }];
      }),
    },
  };
}

export async function getStatsServiceOptions(): Promise<Array<{ id: string; name: string }>> {
  const db = await currentDb();
  return db.service.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
}
