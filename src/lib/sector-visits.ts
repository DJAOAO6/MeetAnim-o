import "server-only";
import type { Appointment } from "@/data/appointments";
import { parseDateIdToLocalNoon } from "@/lib/booking-validation";
import type { ScopedPrismaClient } from "@/lib/db";
import { interventionOccursOn, visitInIntervention } from "@/lib/interventions";
import { getPlannedInterventions } from "@/lib/interventions-data";
import { moduleOpenFor } from "@/lib/organization";
import { weekdayLabelFor } from "@/lib/tour-schedule";

/**
 * Marque les rendez-vous à domicile saisis à la main qui tombent dans une
 * intervention de secteur (décision de Loïc, 2026-12-21) : ils prennent la
 * même couleur que ceux réservés en ligne. Calculé à la lecture, jamais
 * enregistré : déplacer le rendez-vous ou l'intervention suffit à mettre la
 * couleur à jour. Sans adresse localisée, on ne devine pas.
 */
export async function withSectorVisits(db: ScopedPrismaClient, appointments: Appointment[]): Promise<Appointment[]> {
  const candidate = (item: Appointment) => item.mode === "home" && item.status !== "cancelled" && !item.interventionId && item.latitude != null && item.longitude != null;
  if (!appointments.some(candidate) || !(await moduleOpenFor(db, "TOURS"))) return appointments;
  const interventions = await getPlannedInterventions(db, { publishedOnly: false });
  if (interventions.length === 0) return appointments;
  return appointments.map((item) => {
    if (!candidate(item)) return item;
    const weekday = weekdayLabelFor(parseDateIdToLocalNoon(item.date));
    const address = { lat: item.latitude!, lng: item.longitude! };
    return interventions.some((intervention) => interventionOccursOn(intervention, item.date, weekday) && visitInIntervention(intervention, item.start, address))
      ? { ...item, inSector: true }
      : item;
  });
}

export async function withSectorVisit(db: ScopedPrismaClient, appointment: Appointment): Promise<Appointment> {
  return (await withSectorVisits(db, [appointment]))[0];
}
