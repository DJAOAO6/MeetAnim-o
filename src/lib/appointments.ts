import "server-only";
import { requestExpiresAt } from "@/lib/slot-requests";
import { currentDb } from "@/lib/organization";
import { isClientAddress } from "@/lib/map-href";
import { getClientMapLinks } from "@/lib/map-spots";
import { withSectorVisits } from "@/lib/sector-visits";
import { organizationIdOf } from "@/lib/db";
import type { AnimalSpecies } from "@/data/species";
import type { Appointment, AppointmentMode, AppointmentStatus } from "@/data/appointments";
import type { AppointmentStatus as DbAppointmentStatus, VisitMode } from "@/generated/prisma/client";

const modeLabel: Record<VisitMode, AppointmentMode> = {
  CABINET: "cabinet",
  DOMICILE: "home",
};

const statusLabel: Record<DbAppointmentStatus, AppointmentStatus> = {
  PENDING: "pending",
  CONFIRMED: "confirmed",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
};

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Exportée pour appointments-actions.ts et tour-runs-actions.ts (unification
 * des tournées, phase 3 ter) : un fichier "use server" ne peut exporter que
 * des fonctions async (contrainte Next.js) — ce mapper, purement
 * synchrone, vit donc ici plutôt que dans appointments-actions.ts.
 */
export function toAppointment(row: {
  id: string; date: Date; start: string; duration: number; clientId: string | null; clientName: string;
  animalId: string | null; animalName: string; animalSpecies: string | null; animal: { species: string } | null;
  serviceName: string; mode: VisitMode; location: string; price: number; status: DbAppointmentStatus; notes: string;
  postalCode?: string | null; city?: string | null; latitude?: number | null; longitude?: number | null; interventionId?: string | null; visitGroupId?: string | null; completedAutomatically?: boolean;
  slotOptions?: Array<{ id: string; date: Date; start: string; rank: number }>;
  createdAt?: Date;
  client?: { phone: string; email?: string } | null;
}): Appointment {
  return {
    id: row.id,
    date: toIsoDate(row.date),
    start: row.start,
    duration: row.duration,
    clientId: row.clientId ?? undefined,
    clientName: row.clientName,
    clientPhone: row.client?.phone ?? undefined,
    clientHasEmail: Boolean(row.client?.email?.trim()) || undefined,
    animalId: row.animalId ?? undefined,
    animalName: row.animalName,
    animalSpecies: (row.animal?.species ?? row.animalSpecies ?? undefined) as AnimalSpecies | undefined,
    serviceName: row.serviceName,
    mode: modeLabel[row.mode],
    location: row.location,
    price: row.price,
    status: statusLabel[row.status],
    notes: row.notes,
    postalCode: row.postalCode ?? undefined,
    city: row.city ?? undefined,
    latitude: row.latitude ?? undefined,
    longitude: row.longitude ?? undefined,
    interventionId: row.interventionId ?? undefined,
    visitGroupId: row.visitGroupId ?? undefined,
    completedAutomatically: row.completedAutomatically || undefined,
    // Seulement pour une demande en attente qui en propose plusieurs.
    slotOptions: row.slotOptions && row.slotOptions.length > 1
      ? [...row.slotOptions].sort((a, b) => a.rank - b.rank).map((option) => ({ id: option.id, date: toIsoDate(option.date), start: option.start, rank: option.rank }))
      : undefined,
    expiresAt: row.status === "PENDING" && row.createdAt && row.slotOptions && row.slotOptions.length > 1
      ? requestExpiresAt({ createdAt: row.createdAt, slots: row.slotOptions.map((option) => ({ date: toIsoDate(option.date), start: option.start })) }).toISOString()
      : undefined,
    requestedAt: row.status === "PENDING" && row.createdAt ? row.createdAt.toISOString() : undefined,
  };
}

/** Période de rendez-vous, bornes incluses (identifiants YYYY-MM-DD). */
export type AppointmentRange = { from: string; to: string };

/**
 * Fenêtre chargée d'office dans l'espace pro : 2 mois en arrière, 6 en
 * avant. C'est ce dont le tableau de bord (semaine, mois) et l'agenda
 * courant ont besoin. Le reste — l'agenda qui remonte dans le passé, la vue
 * « année », les filtres « passés » et « tous » — est chargé à la demande
 * (AppointmentsProvider.ensureRange).
 *
 * Jusqu'ici tout l'historique partait avec chaque page, et de nouveau à
 * chaque rafraîchissement automatique (toutes les 60 s) : ~466 octets par
 * rendez-vous, sérialisés deux fois — 4,4 Mo par page à 5 000 rendez-vous,
 * sans limite avec les années.
 */
export function defaultAppointmentRange(now: Date = new Date()): AppointmentRange {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 7, 0));
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

export async function getAppointments(range: AppointmentRange): Promise<Appointment[]> {
  const db = await currentDb();
  const appointments = await db.appointment.findMany({
    where: { date: { gte: new Date(`${range.from}T00:00:00.000Z`), lte: new Date(`${range.to}T00:00:00.000Z`) } },
    orderBy: { date: "asc" },
    include: { animal: { select: { species: true } }, client: { select: { phone: true, email: true } }, slotOptions: { select: { id: true, date: true, start: true, rank: true } } },
  });

  // Demandes annulées par expiration : la tâche planifiée l'écrit dans le
  // journal (expire-requests.ts, metadata.expired). Le journal n'est pas
  // cloisonné d'office : filtre explicite sur l'espace courant.
  const cancelledIds = appointments.filter((appointment) => appointment.status === "CANCELLED").map((appointment) => appointment.id);
  const expiredIds = new Set(cancelledIds.length === 0 ? [] : (await db.auditLog.findMany({
    where: {
      organizationId: organizationIdOf(db),
      entityType: "Appointment",
      entityId: { in: cancelledIds },
      action: "APPOINTMENT_STATUS_CHANGED",
      metadata: { path: ["expired"], equals: true },
    },
    select: { entityId: true },
  })).map((entry) => entry.entityId));

  // Même conversion que partout ailleurs (toAppointment) : une copie qui
  // oubliait l'adresse et ses coordonnées privait l'agenda de la mention
  // « hors secteur » des demandes à domicile.
  // Photos des animaux : l'adresse seulement, jamais l'image (en data: sur
  // la fiche, elle alourdirait chaque page) ; voir /api/animals/[id]/photo.
  const animalIds = [...new Set(appointments.flatMap((row) => row.animalId ? [row.animalId] : []))];
  const withPhoto = new Map(animalIds.length === 0 ? [] : (await db.animal.findMany({
    where: { id: { in: animalIds }, photo: { not: null } },
    select: { id: true, updatedAt: true },
  })).map((animal) => [animal.id, animalPhotoUrl(animal.id, animal.updatedAt)]));

  const mapLinks = await getClientMapLinks(db, [...new Set(appointments.flatMap((row) => row.clientId ? [row.clientId] : []))]);

  return withSectorVisits(db, appointments.map((row) => {
    const links = row.clientId ? mapLinks.get(row.clientId) : undefined;
    const appointment = { ...toAppointment(row), animalPhoto: (row.animalId && withPhoto.get(row.animalId)) || null, mapHref: (row.animalId ? links?.animals[row.animalId] : null) ?? links?.client ?? null, clientPoint: links?.point && row.mode === "DOMICILE" && row.latitude == null && isClientAddress(row.location, links.address) ? links.point : null };
    return expiredIds.has(row.id) ? { ...appointment, expired: true } : appointment;
  }));
}

/** Adresse de la photo d'un animal ; `v` change quand sa fiche change. */
export function animalPhotoUrl(animalId: string, updatedAt: Date): string {
  return `/api/animals/${encodeURIComponent(animalId)}/photo?v=${updatedAt.getTime()}`;
}
