"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { requireModule } from "@/lib/module-access";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import { currentDb } from "@/lib/organization";
import { logSettingsChange } from "@/lib/audit";
import type { ScopedPrismaClient } from "@/lib/db";
import { parisDateId } from "@/lib/paris-time";
import { parseDateIdToLocalNoon, toLocalDateId } from "@/lib/booking-validation";
import { weekdayLabelFor } from "@/lib/tour-schedule";
import { loadTerritory, type TerritoryType } from "@/lib/territory";
import {
  interventionsClash, parsePerimeter, perimeterProblem, pointInPerimeter,
  type InterventionPolicy, type PlannedIntervention, type Point, type SectorPerimeter,
} from "@/lib/interventions";
import { addDays, hourLabel, longDateLabel, minutesOf, occurrencesBetween, RECURRENCE_OPTIONS } from "@/lib/sectors-shared";
import { zonePerimeter } from "@/lib/sectors";
import type { TourRecurrence } from "@/data/tours";

/**
 * Secteurs d'intervention : enregistrer un secteur, programmer, publier,
 * retirer une date ou annuler une intervention.
 *
 * Tout est revérifié ici : le périmètre (le contour officiel est rechargé
 * côté serveur, jamais pris tel quel du navigateur), les dates, les
 * horaires. Annuler une intervention ne touche jamais aux rendez-vous déjà
 * pris.
 */

const NO_PERMISSION = "Vous n’avez pas la permission de gérer les secteurs.";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Marge minimale entre deux interventions du même jour, pour changer de secteur. */
const MARGIN_MINUTES = 30;
/** Horizon des vérifications de conflit pour une récurrence. */
const CHECK_DAYS = 120;

export type SectorInput = {
  name: string;
  kind: SectorPerimeter["kind"];
  /** Lieu affiché : « Yvetot », « Seine-Maritime ». */
  label: string;
  center: Point | null;
  radiusKm?: number | null;
  /** Code officiel (INSEE) pour une limite administrative. */
  code?: string | null;
};

export type SectorActionResult = { ok: true; id: string } | { ok: false; error: string; confirm?: string[] };

async function guard(): Promise<{ db: ScopedPrismaClient } | { error: string }> {
  await requireModule("TOURS");
  const user = await requireUser();
  if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) return { error: NO_PERMISSION };
  return { db: await currentDb() };
}

function revalidateSectorPages() {
  revalidatePath("/dashboard/secteurs");
  revalidatePath("/dashboard/agenda");
  revalidatePath("/dashboard");
}

const TERRITORY_OF: Record<Exclude<SectorPerimeter["kind"], "RADIUS">, TerritoryType> = { COMMUNE: "commune", DEPARTEMENT: "departement", REGION: "region" };

/** Construit et contrôle le périmètre ; le contour officiel vient de la source, pas du formulaire. */
async function buildPerimeter(input: SectorInput): Promise<{ perimeter: SectorPerimeter } | { error: string }> {
  const label = input.label?.trim().slice(0, 120) ?? "";
  if (!label) return { error: "Choisissez un lieu pour le secteur." };
  if (input.kind === "RADIUS") {
    if (!input.center) return { error: "Choisissez un lieu pour le secteur." };
    const radiusKm = Number(input.radiusKm);
    const perimeter: SectorPerimeter = { kind: "RADIUS", label, center: { lat: Number(input.center.lat), lng: Number(input.center.lng) }, radiusKm: Math.round(radiusKm) };
    const problem = perimeterProblem(perimeter);
    return problem ? { error: problem } : { perimeter };
  }
  if (!(input.kind in TERRITORY_OF)) return { error: "Forme de secteur inconnue." };
  const code = input.code?.trim() ?? "";
  if (!/^[0-9AB]{2,5}$/.test(code)) return { error: "Le code du territoire est invalide." };
  const territory = await loadTerritory(TERRITORY_OF[input.kind], code);
  if (!territory) return { error: "Le contour officiel est indisponible pour le moment. Utilisez un rayon à la place, ou réessayez plus tard." };
  const { south, west, north, east } = territory.bounds;
  const middle = { lat: (south + north) / 2, lng: (west + east) / 2 };
  // Le centre sert à placer le secteur sur la carte et à mesurer la
  // distance au secteur habituel : celui du lieu choisi s'il est dans le
  // contour, sinon le milieu du contour.
  const candidate = input.center && Number.isFinite(input.center.lat) && Number.isFinite(input.center.lng) ? input.center : null;
  const perimeter: SectorPerimeter = { kind: input.kind, label, code, center: middle, geometry: territory.geometry };
  if (candidate && pointInPerimeter(candidate, perimeter)) perimeter.center = { lat: candidate.lat, lng: candidate.lng };
  const problem = perimeterProblem(perimeter);
  return problem ? { error: problem } : { perimeter };
}

function zoneData(name: string, perimeter: SectorPerimeter) {
  return {
    name,
    kind: perimeter.kind,
    centerLabel: perimeter.label,
    centerLatitude: perimeter.center.lat,
    centerLongitude: perimeter.center.lng,
    radiusKm: perimeter.kind === "RADIUS" ? perimeter.radiusKm : null,
    officialCode: perimeter.kind === "RADIUS" ? null : perimeter.code,
    geometry: perimeter.kind === "RADIUS" ? undefined : (perimeter.geometry as unknown as Prisma.InputJsonValue),
  };
}

function samePerimeter(a: SectorPerimeter | null, b: SectorPerimeter): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === "RADIUS" && b.kind === "RADIUS") return a.radiusKm === b.radiusKm && a.center.lat === b.center.lat && a.center.lng === b.center.lng;
  return a.kind !== "RADIUS" && b.kind !== "RADIUS" && a.code === b.code;
}

function dayRange(from: string, to: string): { gte: Date; lt: Date } {
  const start = parseDateIdToLocalNoon(from);
  const end = parseDateIdToLocalNoon(to);
  return { gte: new Date(start.getFullYear(), start.getMonth(), start.getDate()), lt: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1) };
}

/**
 * Enregistre un secteur. Un périmètre modifié passe à la version suivante ;
 * les interventions déjà programmées gardent l'ancien, sauf celles que
 * l'on choisit de mettre à jour (`applyTo`).
 */
export async function saveSectorAction(input: SectorInput & { id?: string; applyTo?: string[]; force?: boolean }): Promise<SectorActionResult> {
  const access = await guard();
  if ("error" in access) return { ok: false, error: access.error };
  const { db } = access;

  const name = input.name?.trim().slice(0, 80) || input.label?.trim().slice(0, 80) || "";
  if (!name) return { ok: false, error: "Donnez un nom au secteur." };
  const built = await buildPerimeter(input);
  if ("error" in built) return { ok: false, error: built.error };
  const { perimeter } = built;

  if (!input.id) {
    const created = await db.zone.create({ data: zoneData(name, perimeter) });
    await logSettingsChange("sector");
    revalidateSectorPages();
    return { ok: true, id: created.id };
  }

  const existing = await db.zone.findUnique({ where: { id: input.id } });
  if (!existing || existing.archivedAt) return { ok: false, error: "Ce secteur n’existe plus." };
  const changed = !samePerimeter(zonePerimeter(existing), perimeter);
  const version = changed ? existing.version + 1 : existing.version;

  const applyTo = changed ? [...new Set(input.applyTo ?? [])] : [];
  const targets = applyTo.length === 0 ? [] : await db.tour.findMany({ where: { id: { in: applyTo }, zoneId: existing.id, status: "ACTIVE", zoneVersion: { not: null } }, select: { id: true } });
  if (targets.length !== applyTo.length) return { ok: false, error: "Une des interventions choisies n’existe plus." };

  if (targets.length > 0 && !input.force) {
    // Les rendez-vous à venir de ces interventions qui sortiraient du
    // nouveau périmètre : ils restent, mais on prévient avant.
    const today = parisDateId();
    const linked = await db.appointment.findMany({
      where: { interventionId: { in: targets.map((target) => target.id) }, status: { in: ["PENDING", "CONFIRMED"] }, date: { gte: dayRange(today, today).gte } },
      select: { latitude: true, longitude: true },
    });
    const leaving = linked.filter((row) => !pointInPerimeter(row.latitude != null && row.longitude != null ? { lat: row.latitude, lng: row.longitude } : null, perimeter)).length;
    if (leaving > 0) {
      return { ok: false, error: "", confirm: [`${leaving} rendez-vous déjà pris ${leaving > 1 ? "se trouvent" : "se trouve"} hors du nouveau périmètre. ${leaving > 1 ? "Ils sont gardés" : "Il est gardé"} : rien n’est annulé.`] };
    }
  }

  await db.zone.update({ where: { id: existing.id }, data: { ...zoneData(name, perimeter), version } });
  if (targets.length > 0) {
    await db.tour.updateMany({
      where: { id: { in: targets.map((target) => target.id) } },
      data: { zoneVersion: version, perimeterSnapshot: perimeter as unknown as Prisma.InputJsonValue },
    });
  }
  await logSettingsChange("sector", { perimeterChanged: changed, interventionsUpdated: targets.length });
  revalidateSectorPages();
  return { ok: true, id: existing.id };
}

/** Archive un secteur : il disparaît de la liste, l'historique des interventions passées reste. */
export async function archiveSectorAction(id: string): Promise<SectorActionResult> {
  const access = await guard();
  if ("error" in access) return { ok: false, error: access.error };
  const { db } = access;
  const zone = await db.zone.findUnique({ where: { id }, select: { id: true, archivedAt: true } });
  if (!zone || zone.archivedAt) return { ok: false, error: "Ce secteur n’existe plus." };
  // Supprimer un secteur annule ses interventions (décision du 2026-12-19) :
  // elles ne sont plus proposées en ligne, les rendez-vous déjà pris restent.
  const cancelled = await db.tour.updateMany({ where: { zoneId: id, status: "ACTIVE", zoneVersion: { not: null } }, data: { status: "INACTIVE", published: false } });
  await db.zone.update({ where: { id }, data: { archivedAt: new Date() } });
  await logSettingsChange("sector-archived", { interventionsCancelled: cancelled.count });
  revalidateSectorPages();
  return { ok: true, id };
}

export type InterventionInput = {
  id?: string;
  /** Secteur enregistré, ou nouveau secteur à créer avec l'intervention. */
  sectorId?: string | null;
  newSector?: SectorInput | null;
  date: string;
  start: string;
  end: string;
  recurrence: TourRecurrence;
  recurrenceUntil?: string | null;
  policy: InterventionPolicy;
  publish: boolean;
  note?: string;
  /** Les avertissements ont été lus : enregistrer quand même. */
  force?: boolean;
};

export type InterventionActionResult = { ok: true; id: string } | { ok: false; error: string; confirm?: string[] };

/**
 * Ce qu'il faut savoir avant d'enregistrer : chevauchement avec une autre
 * intervention, marge trop courte, rendez-vous au cabinet sur la plage,
 * rendez-vous à domicile hors d'un secteur exclusif. Rien n'est déplacé.
 */
async function interventionWarnings(db: ScopedPrismaClient, draft: PlannedIntervention, ignoreId: string | undefined): Promise<string[]> {
  const today = parisDateId();
  const from = draft.dateId && draft.dateId > today ? draft.dateId : today;
  const to = addDays(from, CHECK_DAYS);
  const dates = occurrencesBetween(draft, from, to);
  if (dates.length === 0) return [];
  const warnings: string[] = [];

  const others = await db.tour.findMany({
    where: { status: "ACTIVE", zoneVersion: { not: null }, ...(ignoreId ? { id: { not: ignoreId } } : {}) },
    select: { id: true, name: true, recurrence: true, day: true, dateId: true, startTime: true, endTime: true, recurrenceUntil: true, skippedDates: true, policy: true, published: true, perimeterSnapshot: true },
  });
  for (const other of others) {
    const planned: PlannedIntervention = {
      id: other.id, name: other.name, recurrence: (RECURRENCE_OPTIONS.includes(other.recurrence as TourRecurrence) ? other.recurrence : "Une seule fois") as TourRecurrence,
      day: other.day, dateId: other.dateId, recurrenceUntil: other.recurrenceUntil, skippedDates: other.skippedDates ?? [],
      start: other.startTime, end: other.endTime, policy: other.policy, published: other.published, perimeter: parsePerimeter(other.perimeterSnapshot),
    };
    const shared = occurrencesBetween(planned, from, to).filter((dateId) => dates.includes(dateId));
    if (shared.length === 0) continue;
    const clash = interventionsClash(draft, planned, MARGIN_MINUTES);
    if (clash === "overlap") warnings.push(`Le ${longDateLabel(shared[0], false).toLowerCase()}, « ${other.name} » a lieu en même temps (${hourLabel(other.startTime)} – ${hourLabel(other.endTime)}).`);
    else if (clash === "tight") warnings.push(`Le ${longDateLabel(shared[0], false).toLowerCase()}, moins de ${MARGIN_MINUTES} minutes séparent cette intervention de « ${other.name} » : prévoyez le trajet.`);
  }

  const appointments = await db.appointment.findMany({
    where: { status: { in: ["PENDING", "CONFIRMED"] }, date: dayRange(dates[0], dates[dates.length - 1]) },
    select: { date: true, start: true, duration: true, mode: true, latitude: true, longitude: true },
  });
  const windowStart = minutesOf(draft.start);
  const windowEnd = minutesOf(draft.end);
  let cabinet = 0;
  let outside = 0;
  for (const appointment of appointments) {
    if (!dates.includes(toLocalDateId(appointment.date))) continue;
    const start = minutesOf(appointment.start);
    if (start + appointment.duration <= windowStart || start >= windowEnd) continue;
    if (appointment.mode === "CABINET") cabinet += 1;
    else if (draft.policy === "EXCLUSIVE") {
      const point = appointment.latitude != null && appointment.longitude != null ? { lat: appointment.latitude, lng: appointment.longitude } : null;
      if (!pointInPerimeter(point, draft.perimeter)) outside += 1;
    }
  }
  if (cabinet > 0) warnings.push(`${cabinet} rendez-vous au cabinet ${cabinet > 1 ? "sont" : "est"} déjà prévu${cabinet > 1 ? "s" : ""} sur cette plage : ${cabinet > 1 ? "ils ne sont pas déplacés" : "il n’est pas déplacé"}.`);
  if (outside > 0) warnings.push(`${outside} rendez-vous à domicile hors du secteur ${outside > 1 ? "sont" : "est"} déjà prévu${outside > 1 ? "s" : ""} sur cette plage : ${outside > 1 ? "ils sont gardés" : "il est gardé"}.`);
  return warnings;
}

export async function saveInterventionAction(input: InterventionInput): Promise<InterventionActionResult> {
  const access = await guard();
  if ("error" in access) return { ok: false, error: access.error };
  const { db } = access;

  if (!DATE_PATTERN.test(input.date ?? "") || toLocalDateId(parseDateIdToLocalNoon(input.date)) !== input.date) return { ok: false, error: "Choisissez une date." };
  if (!TIME_PATTERN.test(input.start ?? "") || !TIME_PATTERN.test(input.end ?? "")) return { ok: false, error: "Indiquez les horaires." };
  if (minutesOf(input.end) <= minutesOf(input.start)) return { ok: false, error: "L’heure de fin doit être après l’heure de début." };
  if (!RECURRENCE_OPTIONS.includes(input.recurrence)) return { ok: false, error: "Choisissez une répétition." };
  if (input.policy !== "PRIORITY" && input.policy !== "EXCLUSIVE") return { ok: false, error: "Choisissez qui peut réserver." };
  const recurrenceUntil = input.recurrence === "Une seule fois" ? null : input.recurrenceUntil?.trim() || null;
  if (recurrenceUntil && (!DATE_PATTERN.test(recurrenceUntil) || recurrenceUntil < input.date)) return { ok: false, error: "La date de fin de la répétition doit suivre la première date." };
  if (!input.id && input.date < parisDateId()) return { ok: false, error: "Choisissez une date à venir." };

  const existing = input.id ? await db.tour.findUnique({ where: { id: input.id } }) : null;
  if (input.id && (!existing || existing.zoneVersion == null)) return { ok: false, error: "Cette intervention n’existe plus." };

  // Le secteur : enregistré (relu ici) ou nouveau (créé seulement si tout le reste est valide).
  let sector: { id: string | null; name: string; version: number; perimeter: SectorPerimeter; data?: ReturnType<typeof zoneData> };
  if (input.newSector) {
    const built = await buildPerimeter(input.newSector);
    if ("error" in built) return { ok: false, error: built.error };
    const name = input.newSector.name?.trim().slice(0, 80) || built.perimeter.label;
    sector = { id: null, name, version: 1, perimeter: built.perimeter, data: zoneData(name, built.perimeter) };
  } else {
    const zone = input.sectorId ? await db.zone.findUnique({ where: { id: input.sectorId } }) : null;
    const perimeter = zone && !zone.archivedAt ? zonePerimeter(zone) : null;
    if (!zone || !perimeter) return { ok: false, error: "Choisissez un secteur." };
    // En modification, sans changer de secteur : l'intervention garde le
    // périmètre avec lequel elle a été programmée.
    const keep = existing && existing.zoneId === zone.id ? parsePerimeter(existing.perimeterSnapshot) : null;
    sector = { id: zone.id, name: zone.name, version: keep ? existing!.zoneVersion ?? zone.version : zone.version, perimeter: keep ?? perimeter };
  }

  const weekday = weekdayLabelFor(parseDateIdToLocalNoon(input.date));
  const draft: PlannedIntervention = {
    id: input.id ?? "draft", name: sector.name, recurrence: input.recurrence, day: weekday, dateId: input.date,
    recurrenceUntil, skippedDates: existing?.skippedDates ?? [], start: input.start, end: input.end,
    policy: input.policy, published: input.publish, perimeter: sector.perimeter,
  };

  if (!input.force) {
    const warnings = await interventionWarnings(db, draft, input.id);
    if (warnings.length > 0) return { ok: false, error: "", confirm: warnings };
  }

  const zoneId = sector.id ?? (await db.zone.create({ data: sector.data! })).id;
  const data = {
    name: sector.name,
    recurrence: input.recurrence,
    day: weekday,
    dateId: input.date,
    dateLabel: longDateLabel(input.date),
    startTime: input.start,
    endTime: input.end,
    zoneId,
    published: input.publish,
    policy: input.policy,
    recurrenceUntil,
    zoneVersion: sector.version,
    perimeterSnapshot: sector.perimeter as unknown as Prisma.InputJsonValue,
    note: input.note?.trim().slice(0, 500) || null,
  };
  const row = existing
    ? await db.tour.update({ where: { id: existing.id }, data: { ...data, zones: { set: [{ id: zoneId }] } } })
    : await db.tour.create({ data: { ...data, startType: "CABINET", zones: { connect: [{ id: zoneId }] } } });

  await logSettingsChange("intervention", { published: input.publish, policy: input.policy });
  revalidateSectorPages();
  return { ok: true, id: row.id };
}

async function findIntervention(db: ScopedPrismaClient, id: string) {
  const row = await db.tour.findUnique({ where: { id } });
  return row && row.zoneVersion != null && row.status === "ACTIVE" ? row : null;
}

export async function setInterventionPublishedAction(id: string, published: boolean): Promise<InterventionActionResult> {
  const access = await guard();
  if ("error" in access) return { ok: false, error: access.error };
  const row = await findIntervention(access.db, id);
  if (!row) return { ok: false, error: "Cette intervention n’existe plus." };
  await access.db.tour.update({ where: { id }, data: { published: Boolean(published) } });
  await logSettingsChange("intervention-published", { published: Boolean(published) });
  revalidateSectorPages();
  return { ok: true, id };
}

/** Retire une seule date d'une intervention répétée ; une intervention unique est annulée. */
export async function skipInterventionDateAction(id: string, dateId: string): Promise<InterventionActionResult> {
  const access = await guard();
  if ("error" in access) return { ok: false, error: access.error };
  const row = await findIntervention(access.db, id);
  if (!row) return { ok: false, error: "Cette intervention n’existe plus." };
  if (!DATE_PATTERN.test(dateId ?? "")) return { ok: false, error: "Date invalide." };
  if (row.recurrence === "Une seule fois") return cancelInterventionAction(id);
  await access.db.tour.update({ where: { id }, data: { skippedDates: [...new Set([...(row.skippedDates ?? []), dateId])].sort() } });
  await logSettingsChange("intervention-date-removed");
  revalidateSectorPages();
  return { ok: true, id };
}

/** Annule l'intervention et ses dates à venir. Les rendez-vous déjà pris restent. */
export async function cancelInterventionAction(id: string): Promise<InterventionActionResult> {
  const access = await guard();
  if ("error" in access) return { ok: false, error: access.error };
  const row = await findIntervention(access.db, id);
  if (!row) return { ok: false, error: "Cette intervention n’existe plus." };
  await access.db.tour.update({ where: { id }, data: { status: "INACTIVE", published: false } });
  await logSettingsChange("intervention-cancelled");
  revalidateSectorPages();
  return { ok: true, id };
}
