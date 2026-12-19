import "server-only";
import type { ScopedPrismaClient } from "@/lib/db";
import { parsePerimeter, type PlannedIntervention } from "@/lib/interventions";
import type { TourRecurrence } from "@/data/tours";

const RECURRENCES: TourRecurrence[] = ["Toutes les semaines", "Toutes les deux semaines", "Tous les mois", "Une seule fois"];

/**
 * Interventions planifiées d'un espace, prêtes pour le moteur de
 * disponibilités.
 *
 * Seules comptent celles qui portent un périmètre enregistré : les
 * tournées créées avant la refonte n'en ont pas, et gardent exactement leur
 * comportement d'avant (une simple recommandation, sans rien ouvrir ni
 * fermer).
 */
export async function getPlannedInterventions(db: ScopedPrismaClient, options: { publishedOnly: boolean }): Promise<PlannedIntervention[]> {
  const rows = await db.tour.findMany({
    where: { status: "ACTIVE", ...(options.publishedOnly ? { published: true } : {}) },
    select: {
      id: true, name: true, recurrence: true, day: true, dateId: true, startTime: true, endTime: true,
      published: true, policy: true, recurrenceUntil: true, skippedDates: true, perimeterSnapshot: true,
    },
  });
  return rows.flatMap((row): PlannedIntervention[] => {
    const perimeter = parsePerimeter(row.perimeterSnapshot);
    if (!perimeter) return [];
    const recurrence = RECURRENCES.includes(row.recurrence as TourRecurrence) ? (row.recurrence as TourRecurrence) : "Une seule fois";
    return [{
      id: row.id,
      name: row.name,
      recurrence,
      day: row.day,
      dateId: row.dateId,
      recurrenceUntil: row.recurrenceUntil,
      skippedDates: row.skippedDates ?? [],
      start: row.startTime,
      end: row.endTime,
      policy: row.policy,
      published: row.published,
      perimeter,
    }];
  });
}
