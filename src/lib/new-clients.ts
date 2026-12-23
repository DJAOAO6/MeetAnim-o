import "server-only";
import type { ScopedPrismaClient } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Séances réellement tenues. Un rendez-vous confirmé et passé compte aussi :
 * l'automatisme (chantier C7) ne rebascule jamais l'historique d'avant sa
 * mise en service, ni ce qui s'est terminé pendant qu'il était désactivé.
 */
export function realizedConditions(now: Date): Prisma.AppointmentWhereInput[] {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return [{ status: "COMPLETED" }, { status: "CONFIRMED", date: { lt: today } }];
}

/**
 * Nouveau client : sa première séance, et non la création de sa fiche. Une
 * seule règle pour l'accueil et les statistiques. Un client importé était
 * déjà client avant le logiciel : il ne compte jamais. Rend la date de la
 * première séance de chaque client.
 */
export async function firstVisits(db: ScopedPrismaClient, now: Date = new Date(), clientIds?: string[]): Promise<Map<string, Date>> {
  const rows = await db.appointment.groupBy({
    by: ["clientId"],
    where: { clientId: clientIds ? { in: clientIds } : { not: null }, client: { importId: null }, OR: realizedConditions(now) },
    _min: { date: true },
  });
  return new Map(rows.flatMap((row) => row.clientId && row._min.date ? [[row.clientId, row._min.date] as const] : []));
}

/** Le jour (YYYY-MM-DD) de chaque première séance depuis `from`. */
export async function firstVisitsSince(db: ScopedPrismaClient, from: Date, now: Date = new Date()): Promise<string[]> {
  return [...(await firstVisits(db, now)).values()].filter((date) => date >= from).map((date) => date.toISOString().slice(0, 10));
}
