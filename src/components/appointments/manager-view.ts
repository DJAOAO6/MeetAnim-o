import type { Appointment } from "@/data/appointments";
import { capitalizeFirst } from "@/lib/format";

/**
 * Ce que montre la fenêtre « Gestion des rendez-vous » (chantier 8, phase 2),
 * sans React : quelles demandes vont dans « À traiter », quels rendez-vous
 * dans la liste, dans quel ordre, sous quel titre de jour. Les règles sont
 * ici pour être testées seules (tests-unit/manager-view.test.ts).
 */

export type ManagerTab = "upcoming" | "history";
export type ManagerPlace = "all" | "cabinet" | "home";

export type ManagerView = {
  tab: ManagerTab;
  place: ManagerPlace;
  search: string;
};

export const defaultManagerView: ManagerView = { tab: "upcoming", place: "all", search: "" };

/** Nombre de demandes visibles avant « Voir les N autres demandes ». */
export const VISIBLE_REQUESTS = 3;

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("fr-FR");
}

/** Recherche « Client ou animal » et filtre de lieu : communs au bloc et à la liste. */
export function matchesView(appointment: Appointment, view: Pick<ManagerView, "place" | "search">): boolean {
  if (view.place !== "all" && appointment.mode !== view.place) return false;
  const query = normalize(view.search.trim());
  return query === "" || normalize(`${appointment.animalName} ${appointment.clientName}`).includes(query);
}

/** La première échéance d'une demande à plusieurs horaires, sinon null. */
function expiresAt(appointment: Appointment): number | null {
  if ((appointment.slotOptions?.length ?? 0) < 2 || !appointment.expiresAt) return null;
  const time = new Date(appointment.expiresAt).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * Toutes les demandes en attente, quelle que soit leur date (une demande
 * passée sans réponse reste à traiter). Celles qui expirent d'abord, puis
 * par date et heure.
 */
export function pendingRequests(appointments: Appointment[], view: Pick<ManagerView, "place" | "search">): Appointment[] {
  return appointments
    .filter((appointment) => appointment.status === "pending" && matchesView(appointment, view))
    .sort((first, second) => {
      const a = expiresAt(first);
      const b = expiresAt(second);
      if (a !== null && b !== null && a !== b) return a - b;
      if (a !== null && b === null) return -1;
      if (a === null && b !== null) return 1;
      return `${first.date} ${first.start}`.localeCompare(`${second.date} ${second.start}`);
    });
}

/** Le rendez-vous est-il de l'historique (passé, terminé ou annulé) ? Jamais une demande. */
export function isHistory(appointment: Appointment, todayId: string): boolean {
  if (appointment.status === "pending") return false;
  return appointment.date < todayId || appointment.status === "completed" || appointment.status === "cancelled";
}

export type DayGroup = { dateId: string; label: string; appointments: Appointment[] };

/**
 * La liste sous le bloc : À venir = confirmés à partir d'aujourd'hui, jours
 * et heures croissants ; Historique = passés, terminés, annulés, du jour le
 * plus récent au plus ancien, heures croissantes dans un jour.
 */
export function listGroups(appointments: Appointment[], view: ManagerView, todayId: string): DayGroup[] {
  const rows = appointments.filter((appointment) => {
    if (!matchesView(appointment, view)) return false;
    if (view.tab === "history") return isHistory(appointment, todayId);
    return appointment.status === "confirmed" && appointment.date >= todayId;
  });
  const byDay = new Map<string, Appointment[]>();
  for (const appointment of rows) byDay.set(appointment.date, [...(byDay.get(appointment.date) ?? []), appointment]);
  const days = [...byDay.keys()].sort();
  if (view.tab === "history") days.reverse();
  return days.map((day) => ({
    dateId: day,
    label: dayLabel(day, todayId),
    appointments: byDay.get(day)!.sort((first, second) => first.start.localeCompare(second.start)),
  }));
}

function dateOf(dateId: string): Date {
  const [year, month, day] = dateId.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function shiftDay(dateId: string, days: number): string {
  const date = dateOf(dateId);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * « Aujourd’hui, mardi 15 décembre », « Demain, mercredi 16 décembre »,
 * « Jeudi 17 décembre » ; l'année seulement quand ce n'est pas celle d'aujourd'hui.
 */
export function dayLabel(dateId: string, todayId: string): string {
  const sameYear = dateId.slice(0, 4) === todayId.slice(0, 4);
  const formatted = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(sameYear ? {} : { year: "numeric" }) }).format(dateOf(dateId));
  if (dateId === todayId) return `Aujourd’hui, ${formatted}`;
  if (dateId === shiftDay(todayId, 1)) return `Demain, ${formatted}`;
  return capitalizeFirst(formatted);
}

/** « Mercredi 16 déc. » : la date courte d'une demande. */
export function shortDayLabel(dateId: string): string {
  return capitalizeFirst(new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "short" }).format(dateOf(dateId)));
}

/** « 1 h », « 45 min », « 1 h 30 ». */
export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`;
}
