"use server";

import { followUpPlanFor, type PlannedFollowUp } from "@/lib/follow-up-plan";
import { parisWallTimeToDate } from "@/lib/paris-time";
import { randomUUID } from "node:crypto";
import { MAX_VISIT_ANIMALS, visitSummary } from "@/lib/visit-group";
import { requestedSlots } from "@/lib/slot-requests";
import { ensureConsultation, markAppointmentCompleted, undoCompletion } from "@/lib/appointment-completion";
import { rateLimitKey } from "@/lib/privacy";
import { requestIp } from "@/lib/request-ip";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { organizationIdOf, type ScopedPrismaClient } from "@/lib/db";
import { currentDb, dbForSlug, moduleOpenFor } from "@/lib/organization";
import { getPlannedInterventions } from "@/lib/interventions-data";
import { MAX_APPOINTMENT_MINUTES, MIN_APPOINTMENT_MINUTES, isAppointmentDuration } from "@/data/durations";
import { interventionForSlot, interventionOccursOn, type Point } from "@/lib/interventions";
import { weekdayLabelFor } from "@/lib/tour-schedule";
import { geocodeClientAddress } from "@/lib/maps/geocoding-provider";
import { foreignReferenceError } from "@/lib/owned-references";
import { getCurrentUser } from "@/lib/auth/dal";
import { logAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/auth/permissions";
import { findDuplicates, type DuplicateReason } from "@/lib/client-identity";
import { mergeClients } from "@/lib/client-merge";
import { isRateLimited, recordAttempt } from "@/lib/rate-limit";
import { avatarBackgroundFor, avatarForSpecies } from "@/data/animal-visuals";
import type { Appointment, AppointmentMode, AppointmentStatus } from "@/data/appointments";
import type { AppointmentStatus as DbAppointmentStatus, VisitMode } from "@/generated/prisma/client";
import { computeAgeLabel } from "@/lib/animal-age";
import { getAppointments, toAppointment } from "@/lib/appointments";
import { withSectorVisit, withSectorVisits } from "@/lib/sector-visits";
import { getPublicZones } from "@/lib/tours";
import { getPublicServices } from "@/lib/services-actions";
import { getBookingWindowStartId } from "@/lib/public-schedule";
import { getAvailability, getBusinessProfile } from "@/lib/business-profile-actions";
import { getDayAvailability } from "@/lib/availability";
import { haversineDistanceKm } from "@/lib/geo";
import { AVERAGE_SPEED_KMH, ROAD_DETOUR_FACTOR } from "@/lib/tour-estimate";
import type { Coordinates } from "@/data/tours";
import { getEmailProvider, professionalReplyTo } from "@/lib/email/provider";
import { bookingRequestClientTemplate, bookingRequestProfessionalTemplate } from "@/lib/email/templates";
import { emailIdentityOf } from "@/lib/email/identity";
import {
  notifyAppointmentCancelled,
  notifyAppointmentConfirmed,
  notifyAppointmentDeclined,
  notifyAppointmentPlaceChanged,
  notifyAppointmentRescheduled,
  type AppointmentEmailSnapshot,
} from "@/lib/email/appointment-status-notifications";
import {
  BOOKING_WINDOW_DAYS,
  computeTotalPrice,
  findServiceById,
  chainVisitStarts,
  conflictsWith,
  conflictsWithVisit,
  fitsWithinOpenHours,
  type AppointmentBuffers,
  type BufferedMode,
  type OccupiedInterval,
  formatBookingDateLabels,
  formatBookingReference,
  intervalsOverlap,
  isBookingDateAcceptable,
  isModeAvailableForService,
  parseDateIdToLocalNoon,
  passesMinimumFillTime,
  publicBookingCoreSchema,
  minutesToTime,
  timeToMinutes,
  toLocalDateId,
} from "@/lib/booking-validation";
import { Prisma } from "@/generated/prisma/client";
import { getGoogleBusyPeriods, mapBusyPeriodsToOccupiedIntervals } from "@/lib/calendar/calendar-freebusy";
import { syncAppointmentToCalendars } from "@/lib/calendar/calendar-sync";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";

import { deNom } from "@/lib/format";

const dbMode: Record<AppointmentMode, VisitMode> = { cabinet: "CABINET", home: "DOMICILE" };
const modeLabel: Record<VisitMode, AppointmentMode> = { CABINET: "cabinet", DOMICILE: "home" };
const COMPLETE_PENDING_ERROR = "Acceptez d’abord la demande : seul un rendez-vous confirmé peut être marqué comme réalisé.";

const dbStatus: Record<AppointmentStatus, DbAppointmentStatus> = { pending: "PENDING", confirmed: "CONFIRMED", completed: "COMPLETED", cancelled: "CANCELLED" };
const statusLabel: Record<DbAppointmentStatus, AppointmentStatus> = { PENDING: "pending", CONFIRMED: "confirmed", COMPLETED: "completed", CANCELLED: "cancelled" };

function toDate(dateId: string): Date {
  return new Date(`${dateId}T00:00:00.000Z`);
}


/**
 * Choisit le bon email de suivi (ou aucun) à partir de la transition de
 * statut, partagée par updateAppointmentStatusAction (ne change jamais que
 * le statut) et saveAppointmentAction (peut changer statut et/ou date/heure
 * dans le même enregistrement). Une transition non couverte ci-dessous
 * (ex. confirmed → completed) n'envoie rien : il n'existe pas de gabarit
 * dédié pour ce cas, et "Consultation réalisée" n'est pas un événement dont
 * le client a besoin d'être notifié par email.
 *
 * Un rendez-vous confirmé qu'on déplace n'écrit au client que si le
 * professionnel l'a demandé (notifyMove). Une demande en attente, elle,
 * envoie toujours le nouvel horaire proposé.
 */
async function notifyAppointmentChange(db: ScopedPrismaClient, clientId: string | null, previousStatus: AppointmentStatus, nextStatus: AppointmentStatus, dateOrTimeChanged: boolean, snapshot: AppointmentEmailSnapshot, { placeChanged = false, notifyMove = false }: { placeChanged?: boolean; notifyMove?: boolean } = {}): Promise<void> {
  if (previousStatus === "pending" && nextStatus === "confirmed") {
    await notifyAppointmentConfirmed(db, clientId, snapshot);
  } else if (previousStatus === "pending" && nextStatus === "cancelled") {
    await notifyAppointmentDeclined(db, clientId, snapshot);
  } else if (previousStatus === "confirmed" && nextStatus === "cancelled") {
    await notifyAppointmentCancelled(db, clientId, snapshot);
  } else if (previousStatus === nextStatus && nextStatus !== "cancelled" && dateOrTimeChanged) {
    if (previousStatus === "pending" || notifyMove) await notifyAppointmentRescheduled(db, clientId, snapshot);
  } else if (previousStatus === nextStatus && nextStatus === "confirmed" && placeChanged) {
    await notifyAppointmentPlaceChanged(db, clientId, snapshot);
  }
}

/**
 * Le cabinet et le domicile partagent un seul agenda : un rendez-vous ne
 * peut jamais chevaucher un autre rendez-vous non annulé, quel que soit le
 * mode. Compare de vrais intervalles [start, start+duration) plutôt qu'une
 * égalité stricte sur l'heure de départ — un soin de 60 min à 09:00 doit
 * bloquer 09:30, pas seulement une nouvelle demande à 09:00 pile.
 *
 * Reste une vérification applicative (pas une contrainte SQL sur
 * intervalles, disproportionnée ici) : la migration
 * 20260828104850_add_appointment_slot_unique_constraint ajoute un filet de
 * sécurité en base, mais seulement pour la duplication exacte d'un même
 * horaire de départ — voir handlePotentialSlotConflict ci-dessous pour le
 * cas où cette vérification applicative perdrait malgré tout la course.
 */
async function hasConflict(db: ScopedPrismaClient, dateId: string, start: string, duration: number, mode: BufferedMode, excludeId?: string | string[], visitGroupId?: string | null): Promise<boolean> {
  // Les rendez-vous, horaires et agendas Google du cabinet concerné, et de
  // lui seul : le 9 h d'un professionnel n'occupe pas celui d'un autre.
  const [availability, googleBusyPeriods] = await Promise.all([
    getAvailability(db),
    // Best-effort (jamais levée, jamais bloquante — voir calendar-freebusy.ts) :
    // revalidation serveur de la disponibilité Google (étape 11 du chantier
    // calendrier), jamais seulement affichée côté client.
    getGoogleBusyPeriods(organizationIdOf(db), `${dateId}T00:00:00.000Z`, `${dateId}T23:59:59.999Z`),
  ]);

  if (await appointmentConflictIn(db, dateId, start, duration, mode, availability, excludeId, visitGroupId)) return true;

  const startMinutes = timeToMinutes(start);
  const googleIntervals = mapBusyPeriodsToOccupiedIntervals(googleBusyPeriods)[dateId] ?? [];
  return googleIntervals.some((interval) => intervalsOverlap(startMinutes, duration, timeToMinutes(interval.start), interval.duration));
}

/**
 * Juste ce qu'il faut pour détecter un chevauchement : n'importe quel client
 * Prisma convient, cloisonné par espace ou non, ce qui permet d'appeler cette
 * vérification aussi bien depuis l'agenda d'un praticien que depuis la
 * réservation publique.
 */
type AppointmentReader = {
  appointment: {
    findMany(args: {
      where: Prisma.AppointmentWhereInput;
      select: { start: true; duration: true; mode: true; visitGroupId: true };
    }): Promise<Array<{ start: string; duration: number; mode: VisitMode; visitGroupId: string | null }>>;
  };
  appointmentSlotOption: {
    findMany(args: {
      where: Prisma.AppointmentSlotOptionWhereInput;
      select: { start: true; appointment: { select: { duration: true; mode: true } } };
    }): Promise<Array<{ start: string; appointment: { duration: number; mode: VisitMode } }>>;
  };
};

/**
 * Horaires proposés par les demandes en attente (chantier C8) : chacun est
 * occupé comme un rendez-vous, avec les tampons du mode de la demande, tant
 * qu'elle attend. Une demande annulée ou confirmée ne retient plus rien.
 * `excludeAppointmentIds` : la demande elle-même, quand on retient l'un de
 * ses horaires.
 */
async function pendingOptionsOn(db: Pick<AppointmentReader, "appointmentSlotOption">, range: Prisma.DateTimeFilter | Date, excludeAppointmentIds: string[] = []) {
  return db.appointmentSlotOption.findMany({
    where: { date: range, appointment: { status: "PENDING", ...(excludeAppointmentIds.length > 0 ? { id: { notIn: excludeAppointmentIds } } : {}) } },
    select: { start: true, appointment: { select: { duration: true, mode: true } } },
  });
}

/**
 * Chevauchement avec un rendez-vous déjà en base — la partie de hasConflict
 * qui peut être perdue dans une course, isolée pour être rejouée sous verrou
 * (withSlotLock) avec le client de la transaction.
 */
async function appointmentConflictIn(db: AppointmentReader, dateId: string, start: string, duration: number, mode: BufferedMode, buffers: AppointmentBuffers, excludeId?: string | string[], visitGroupId?: string | null): Promise<boolean> {
  const sameDayAppointments = await db.appointment.findMany({
    where: {
      date: toDate(dateId),
      status: { not: "CANCELLED" },
      ...(Array.isArray(excludeId) ? { id: { notIn: excludeId } } : excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { start: true, duration: true, mode: true, visitGroupId: true },
  });

  // Trajet et pause comptent après chaque rendez-vous, l'existant comme le
  // nouveau (conflictsWith) : un rendez-vous à domicile placé juste avant un
  // autre doit lui aussi laisser le temps de revenir. Sauf entre deux
  // rendez-vous d'une même visite (chantier C6), enchaînés sans tampon.
  const candidate = { start: timeToMinutes(start), duration, mode, visitGroupId };
  if (sameDayAppointments.some((appointment) =>
    conflictsWithVisit(candidate, { start: timeToMinutes(appointment.start), duration: appointment.duration, mode: appointment.mode, visitGroupId: appointment.visitGroupId }, buffers))) return true;

  // Les horaires verrouillés par une demande à plusieurs horaires (C8).
  const excluded = Array.isArray(excludeId) ? excludeId : excludeId ? [excludeId] : [];
  const options = await pendingOptionsOn(db, toDate(dateId), excluded);
  return options.some((option) => conflictsWith(candidate, { start: timeToMinutes(option.start), duration: option.appointment.duration, mode: option.appointment.mode }, buffers));
}

/**
 * Le créneau est-il retenu en option par une demande en attente ? Renvoie le
 * nom du client de cette demande : le professionnel qui pose lui-même un
 * rendez-vous dessus doit savoir à quelle demande répondre d'abord.
 */
async function optionHolderOn(db: ScopedPrismaClient, dateId: string, start: string, duration: number, mode: BufferedMode, buffers: AppointmentBuffers, excludeAppointmentIds: string[] = []): Promise<string | null> {
  const options = await db.appointmentSlotOption.findMany({
    where: { date: toDate(dateId), appointment: { status: "PENDING", ...(excludeAppointmentIds.length > 0 ? { id: { notIn: excludeAppointmentIds } } : {}) } },
    select: { start: true, appointment: { select: { duration: true, mode: true, clientName: true } } },
  });
  const candidate = { start: timeToMinutes(start), duration, mode };
  const held = options.find((option) => conflictsWith(candidate, { start: timeToMinutes(option.start), duration: option.appointment.duration, mode: option.appointment.mode }, buffers));
  return held ? held.appointment.clientName : null;
}

function optionHeldError(clientName: string): string {
  return `Ce créneau est réservé en option par la demande ${deNom(clientName)} — répondez-y d’abord.`;
}

/**
 * Recouvrement avec un créneau bloqué par le praticien ce jour-là. Réservé à
 * la réservation publique : le praticien, lui, peut poser un rendez-vous sur
 * son propre blocage.
 */
async function blockedSlotConflictIn(db: ScopedPrismaClient, dateId: string, start: string, duration: number): Promise<boolean> {
  const blocked = await db.blockedSlot.findMany({ where: { date: toDate(dateId) }, select: { startTime: true, endTime: true } });
  const startMinutes = timeToMinutes(start);
  return blocked.some((slot) => intervalsOverlap(startMinutes, duration, timeToMinutes(slot.startTime), timeToMinutes(slot.endTime) - timeToMinutes(slot.startTime)));
}

/**
 * Verrou de la journée concernée, à poser en tout début de transaction.
 *
 * hasConflict() puis create() ne sont pas atomiques : deux demandes qui se
 * chevauchent (14 h 00 et 14 h 30) arrivées au même instant passaient toutes
 * les deux la vérification, et l'index unique (date, start) ne les arrêtait
 * pas puisqu'elles ne commencent pas à la même minute — constaté par
 * tests/audit/audit-security.spec.ts.
 *
 * Le verrou consultatif sérialise les écritures d'une même journée, et
 * seulement d'une même journée : deux réservations sur des jours différents
 * ne s'attendent jamais. Il est relâché automatiquement à la fin de la
 * transaction, y compris en cas d'erreur. La vérification rejouée dedans est
 * la seule rapide (la base) : la disponibilité Google, appel réseau, reste
 * vérifiée avant, pour ne jamais tenir un verrou pendant un appel extérieur.
 */
async function lockDay(tx: Pick<Prisma.TransactionClient, "$executeRaw">, organizationId: string, dateId: string): Promise<void> {
  // L'espace fait partie de la clé : deux cabinets ne s'attendent jamais l'un
  // l'autre le même jour (bug B8).
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`appointment-day:${organizationId}:${dateId}`}))`;
}

export type GeoWarning = {
  direction: "previous" | "next";
  // Déjà préposé ("à Louviers" / "au cabinet") : la phrase complète se
  // construit ensuite avec formatGeoWarningMessage (tour-estimate.ts, pas ce
  // fichier "use server" qui ne peut exporter que des fonctions async).
  neighborLabel: string;
  travelMinutes: number;
  gapMinutes: number;
};

export type GeoWarningInput = {
  date: string;
  start: string;
  duration: number;
  mode: AppointmentMode;
  latitude?: number;
  longitude?: number;
  // Exclut le rendez-vous lui-même de la comparaison lors d'une modification
  // — même convention que hasConflict.
  excludeId?: string;
};

/**
 * Avertissement d'incompatibilité géographique (refonte tournées, phase
 * 3.3) : compare la position d'un rendez-vous à domicile en cours de
 * création/déplacement à celle du rendez-vous précédent/suivant le même
 * jour (le cabinet compte comme position via ses coordonnées géocodées —
 * prérequis 0.1), et signale si le temps de trajet estimé (même formule que
 * le mode tournée : haversine × ROAD_DETOUR_FACTOR / AVERAGE_SPEED_KMH)
 * dépasse le temps réellement disponible entre les deux. Purement indicatif
 * — n'empêche jamais l'enregistrement — et silencieux dès qu'une position
 * manque plutôt que de deviner (jamais de valeur par défaut, voir AGENTS.md).
 */
export async function checkGeographicWarningAction(input: GeoWarningInput): Promise<GeoWarning[]> {
  if (input.mode !== "home" || input.latitude == null || input.longitude == null) return [];
  // Cet avertissement lit les rendez-vous de la journée : il n'a rien à dire
  // à qui n'est pas connecté.
  const user = await getCurrentUser();
  if (!user) return [];
  const db = await currentDb();

  const [sameDayAppointments, businessProfile] = await Promise.all([
    db.appointment.findMany({
      where: {
        date: toDate(input.date),
        status: { not: "CANCELLED" },
        ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
      },
      select: { start: true, duration: true, mode: true, city: true, latitude: true, longitude: true },
    }),
    getBusinessProfile(),
  ]);

  const startMinutes = timeToMinutes(input.start);
  const endMinutes = startMinutes + input.duration;
  const thisCoordinates: Coordinates = { lat: input.latitude, lng: input.longitude };
  const cabinetCoordinates: Coordinates | null = businessProfile.latitude != null && businessProfile.longitude != null
    ? { lat: businessProfile.latitude, lng: businessProfile.longitude }
    : null;

  type SameDayAppointment = (typeof sameDayAppointments)[number];
  // Voisin immédiat de chaque côté seulement : un rendez-vous plus loin
  // dans la journée a nécessairement plus de marge, jamais moins.
  let previous: SameDayAppointment | null = null;
  let next: SameDayAppointment | null = null;
  for (const appointment of sameDayAppointments) {
    const appointmentStart = timeToMinutes(appointment.start);
    const appointmentEnd = appointmentStart + appointment.duration;
    if (appointmentEnd <= startMinutes && (!previous || appointmentEnd > timeToMinutes(previous.start) + previous.duration)) previous = appointment;
    if (appointmentStart >= endMinutes && (!next || appointmentStart < timeToMinutes(next.start))) next = appointment;
  }

  function coordinatesFor(appointment: SameDayAppointment): Coordinates | null {
    if (appointment.mode === "CABINET") return cabinetCoordinates;
    return appointment.latitude != null && appointment.longitude != null ? { lat: appointment.latitude, lng: appointment.longitude } : null;
  }

  function labelFor(appointment: SameDayAppointment): string {
    return appointment.mode === "CABINET" ? "au cabinet" : appointment.city ? `à ${appointment.city}` : "à cette adresse";
  }

  function travelMinutesBetween(a: Coordinates, b: Coordinates): number {
    return (haversineDistanceKm(a, b) * ROAD_DETOUR_FACTOR / AVERAGE_SPEED_KMH) * 60;
  }

  const warnings: GeoWarning[] = [];

  if (previous) {
    const coordinates = coordinatesFor(previous);
    const gapMinutes = startMinutes - (timeToMinutes(previous.start) + previous.duration);
    if (coordinates && gapMinutes >= 0) {
      const travelMinutes = travelMinutesBetween(coordinates, thisCoordinates);
      if (travelMinutes > gapMinutes) warnings.push({ direction: "previous", neighborLabel: labelFor(previous), travelMinutes, gapMinutes });
    }
  }

  if (next) {
    const coordinates = coordinatesFor(next);
    const gapMinutes = timeToMinutes(next.start) - endMinutes;
    if (coordinates && gapMinutes >= 0) {
      const travelMinutes = travelMinutesBetween(thisCoordinates, coordinates);
      if (travelMinutes > gapMinutes) warnings.push({ direction: "next", neighborLabel: labelFor(next), travelMinutes, gapMinutes });
    }
  }

  return warnings;
}

/**
 * P2002 (contrainte unique violée) ne peut venir que de l'index partiel sur
 * (date, start) : c'est la même course que hasConflict() vérifie déjà en
 * amont, juste perdue de justesse. Reconvertit cette erreur bas niveau en
 * message utilisateur cohérent avec celui de hasConflict, plutôt que de
 * laisser remonter une exception Prisma brute.
 */
function isSlotUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export type SaveAppointmentInput = {
  id?: string;
  date: string;
  start: string;
  duration: number;
  clientId?: string | null;
  clientName: string;
  animalId?: string | null;
  animalName: string;
  animalSpecies?: string | null;
  serviceName: string;
  mode: AppointmentMode;
  location: string;
  price: number;
  status: AppointmentStatus;
  notes: string;
  // Géocodage de l'adresse (Géoplateforme IGN, AppointmentForm) : bonus pour
  // l'avertissement d'incompatibilité géographique (refonte tournées, phase
  // 3.3) — comme les champs équivalents de PublicBookingInput, jamais
  // garantis valides côté serveur, revalidés via sanitizeGeoFields.
  postalCode?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  /**
   * Visite multi-animaux (chantier C6) : « Seulement ce rendez-vous » — il
   * quitte sa visite et se vérifie comme un rendez-vous seul.
   */
  detachFromVisit?: boolean;
  /** Déplacé : prévenir le client par e-mail. Absent : aucun e-mail de déplacement. */
  notifyMove?: boolean;
};

export type AppointmentActionResult =
  | { ok: true; appointment: Appointment }
  | { ok: false; error: string };

const dateIdFormat = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Rendez-vous d'une période, à la demande : l'espace pro ne charge d'office
 * qu'une fenêtre autour d'aujourd'hui (defaultAppointmentRange), et va
 * chercher le reste quand l'utilisateur en a besoin — agenda qui remonte
 * dans le passé, vue « année », filtres « passés » et « tous ».
 */
export async function getAppointmentsInRangeAction(fromId: string, toId: string): Promise<Appointment[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  if (!dateIdFormat.test(fromId) || !dateIdFormat.test(toId) || toId < fromId) return [];
  return getAppointments({ from: fromId, to: toId });
}

export async function saveAppointmentAction(input: SaveAppointmentInput): Promise<AppointmentActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Session expirée, merci de vous reconnecter." };
  const db = await currentDb();
  const referenceError = await foreignReferenceError(db, { clientId: input.clientId, animalId: input.animalId });
  if (referenceError) return { ok: false, error: referenceError };

  // Chargé avant la mise à jour pour détecter un déplacement réel (date/
  // heure changée) et une transition de statut dans le même enregistrement
  // — ce formulaire modifie les deux à la fois, contrairement à
  // updateAppointmentStatusAction qui ne touche jamais qu'au statut.
  const existing = input.id ? await db.appointment.findUnique({ where: { id: input.id } }) : null;
  // Durée tapée librement : bornée ici aussi. Une durée ancienne, inchangée, reste acceptée.
  if (input.duration !== existing?.duration && !isAppointmentDuration(input.duration)) {
    return { ok: false, error: `La durée doit être comprise entre ${MIN_APPOINTMENT_MINUTES} et ${MAX_APPOINTMENT_MINUTES} minutes.` };
  }
  // Réaliser passe par un rendez-vous confirmé (chantier C7), jamais par une demande en attente.
  if (existing?.status === "PENDING" && input.status === "completed") return { ok: false, error: COMPLETE_PENDING_ERROR };
  const entersCompleted = input.status === "completed" && existing?.status !== "COMPLETED";
  const leavesCompleted = existing?.status === "COMPLETED" && input.status !== "completed";

  const visitGroupId = input.detachFromVisit ? null : existing?.visitGroupId;
  // Un horaire retenu en option par une demande en attente (C8) : refus qui la nomme.
  const optionHolder = await optionHolderOn(db, input.date, input.start, input.duration, input.mode, await getAvailability(db), input.id ? [input.id] : []);
  if (optionHolder) return { ok: false, error: optionHeldError(optionHolder) };
  if (await hasConflict(db, input.date, input.start, input.duration, input.mode, input.id, visitGroupId)) {
    return { ok: false, error: "Ce créneau chevauche un autre rendez-vous (cabinet ou domicile). Choisissez une autre heure." };
  }

  // Bonus, jamais bloquant : n'a de sens qu'à domicile, et une valeur
  // absente/mal formée est simplement ignorée (stockée à null) plutôt que de
  // faire échouer l'enregistrement — même schéma que submitPublicBookingAction.
  const geoFields = input.mode === "home" ? sanitizeGeoFields(input) : {};

  const data = {
    date: toDate(input.date),
    start: input.start,
    duration: input.duration,
    clientId: input.clientId ?? null,
    clientName: input.clientName,
    animalId: input.animalId ?? null,
    animalName: input.animalName,
    animalSpecies: input.animalSpecies ?? null,
    serviceName: input.serviceName,
    mode: dbMode[input.mode],
    location: input.location,
    postalCode: geoFields.postalCode ?? null,
    city: geoFields.city ?? null,
    latitude: geoFields.latitude ?? null,
    longitude: geoFields.longitude ?? null,
    price: input.price,
    status: dbStatus[input.status],
    notes: input.notes,
    ...(input.detachFromVisit ? { visitGroupId: null } : {}),
    ...(entersCompleted ? { completedAt: new Date() } : {}),
    // Déplacé : le rappel déjà envoyé portait l'ancienne date. On le réarme
    // pour que le client soit prévenu du nouvel horaire.
    ...(existing && (existing.date.toISOString().slice(0, 10) !== input.date || existing.start !== input.start) ? { reminderSentAt: null, reminderClaimedAt: null } : {}),
  };

  const buffers = await getAvailability(db);
  let row;
  try {
    row = await db.$transaction(async (tx) => {
      await lockDay(tx, organizationIdOf(db), input.date);
      if (await appointmentConflictIn(tx, input.date, input.start, input.duration, input.mode, buffers, input.id, visitGroupId)) return null;
      const include = { animal: { select: { species: true } }, client: { select: { phone: true, email: true } } } as const;
      const written = input.id
        ? await tx.appointment.update({ where: { id: input.id }, data, include })
        : await tx.appointment.create({ data, include });
      // Réalisé : sa consultation ; plus réalisé (client absent) : elle est retirée.
      if (entersCompleted) await ensureConsultation(tx, written.id);
      if (leavesCompleted) await undoCompletion(tx, written.id);
      // Une demande à plusieurs horaires reprise à la main : le professionnel
      // a fixé l'horaire lui-même, ses options se libèrent.
      if (existing?.status === "PENDING") await tx.appointmentSlotOption.deleteMany({ where: { appointmentId: written.id } });
      return written;
    });
  } catch (error) {
    if (isSlotUniqueConstraintError(error)) {
      return { ok: false, error: "Ce créneau vient d’être pris par un autre rendez-vous. Choisissez une autre heure." };
    }
    throw error;
  }
  if (!row) {
    return { ok: false, error: "Ce créneau vient d’être pris par un autre rendez-vous. Choisissez une autre heure." };
  }

  await logAudit({
    userId: user.id,
    action: input.id ? "APPOINTMENT_UPDATED" : "APPOINTMENT_CREATED",
    entityType: "Appointment",
    entityId: row.id,
  });
  // Sorti de sa visite : s'il n'y reste qu'un rendez-vous, ce n'est plus une visite.
  if (input.detachFromVisit && existing?.visitGroupId) await dissolveLoneVisit(db, existing.visitGroupId);
  revalidatePath("/dashboard");

  // Email de suivi au client, best-effort — uniquement sur une édition d'un
  // rendez-vous existant (jamais à la création), et seulement si le statut
  // change réellement, si la date/l'heure a été déplacée ou si le lieu change.
  // AUDIT-PRODUIT-2026-08-30.md, finding P0 §3.
  if (existing) {
    const previousStatus = statusLabel[existing.status];
    const dateOrTimeChanged = existing.date.toISOString().slice(0, 10) !== input.date || existing.start !== input.start;
    // Cabinet ↔ domicile, ou autre adresse à domicile : le client est prévenu
    // (recette du 2026-12-15, QA-03).
    const placeChanged = existing.mode !== row.mode || (row.mode === "DOMICILE" && existing.location.trim() !== row.location.trim());
    const snapshot: AppointmentEmailSnapshot = { id: row.id, date: toAppointment(row).date, start: row.start, duration: row.duration, mode: modeLabel[row.mode], location: row.location, animalName: row.animalName, serviceName: row.serviceName };
    await notifyAppointmentChange(db, existing.clientId, previousStatus, input.status, dateOrTimeChanged, snapshot, { placeChanged, notifyMove: input.notifyMove === true });
  }

  // Diffusion vers les calendriers externes connectés, après coup (jamais
  // dans le chemin critique de cette réponse) : le rendez-vous interne est
  // déjà définitivement enregistré ci-dessus, un échec Google ne le remet
  // jamais en cause — voir calendar-sync.ts.
  after(() => syncAppointmentToCalendars(row.organizationId, row.id, input.status === "cancelled" ? "cancel" : "upsert").catch(() => {}));

  return { ok: true, appointment: await withSectorVisit(db, toAppointment(row)) };
}

export type VisitItemInput = {
  animalId?: string | null;
  animalName: string;
  animalSpecies?: string | null;
  serviceName: string;
  duration: number;
  price: number;
};

/** Une visite : un client, un lieu, une date, une heure de début, puis un rendez-vous par animal. */
export type SaveVisitInput = Omit<SaveAppointmentInput, "id" | "duration" | "animalId" | "animalName" | "animalSpecies" | "serviceName" | "price"> & {
  items: VisitItemInput[];
};

export type SaveVisitResult =
  | { ok: true; appointments: Appointment[] }
  | { ok: false; error: string };

/**
 * Plusieurs animaux du même client vus à la suite (chantier C6) : un
 * rendez-vous par animal, enchaînés sans tampon entre eux, reliés par un
 * même visitGroupId. Trajet et pause ne comptent qu'après le dernier.
 *
 * Tout ou rien : chaque créneau est vérifié sous le même verrou de journée,
 * et tout est créé dans une seule transaction. Si un seul ne peut pas être
 * placé, rien n'est créé, et le message dit lequel.
 */
export async function saveAppointmentsBatchAction(input: SaveVisitInput): Promise<SaveVisitResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Session expirée, merci de vous reconnecter." };
  const db = await currentDb();

  const items = input.items;
  if (items.length === 0) return { ok: false, error: "Choisissez au moins un animal." };
  if (items.length > MAX_VISIT_ANIMALS) return { ok: false, error: `Une visite compte au plus ${MAX_VISIT_ANIMALS} animaux.` };
  if (!dateIdFormat.test(input.date) || !/^\d{2}:\d{2}$/.test(input.start)) return { ok: false, error: "Date ou heure invalide." };
  for (const item of items) {
    if (!item.animalName.trim()) return { ok: false, error: "Chaque rendez-vous doit nommer son animal." };
    if (!item.serviceName.trim()) return { ok: false, error: `Choisissez une prestation pour ${item.animalName}.` };
    if (!Number.isInteger(item.duration) || item.duration < 5 || item.duration > 480) return { ok: false, error: `Durée invalide pour ${item.animalName}.` };
    if (!Number.isFinite(item.price) || item.price < 0) return { ok: false, error: `Tarif invalide pour ${item.animalName}.` };
  }
  // Le client est de cet espace, et ses animaux sont les siens.
  const clientError = await foreignReferenceError(db, { clientId: input.clientId });
  if (clientError) return { ok: false, error: clientError };
  const animalIds = items.map((item) => item.animalId).filter((id): id is string => Boolean(id));
  if (animalIds.length > 0) {
    const owned = await db.animal.count({ where: { id: { in: animalIds }, ...(input.clientId ? { clientId: input.clientId } : {}) } });
    if (owned !== new Set(animalIds).size) return { ok: false, error: "Un des animaux n’appartient pas à ce client." };
  }

  const starts = chainVisitStarts(timeToMinutes(input.start), items.map((item) => item.duration));
  if (starts[starts.length - 1] + items[items.length - 1].duration > 24 * 60) return { ok: false, error: "La visite déborderait sur le lendemain : commencez plus tôt." };
  const planned = items.map((item, index) => ({ ...item, start: minutesToTime(starts[index]) }));
  // Un seul animal : un rendez-vous ordinaire, sans visite.
  const visitGroupId = planned.length > 1 ? randomUUID() : null;
  const conflictMessage = (item: (typeof planned)[number]) => planned.length > 1
    ? `Le rendez-vous ${deNom(item.animalName)} (${item.start}) chevaucherait un autre rendez-vous. Rien n’a été créé : choisissez une autre heure.`
    : "Ce créneau chevauche un autre rendez-vous (cabinet ou domicile). Choisissez une autre heure.";

  // Hors verrou d'abord (agendas externes compris), comme pour un rendez-vous seul.
  const visitBuffers = await getAvailability(db);
  for (const item of planned) {
    const optionHolder = await optionHolderOn(db, input.date, item.start, item.duration, input.mode, visitBuffers);
    if (optionHolder) return { ok: false, error: optionHeldError(optionHolder) };
    if (await hasConflict(db, input.date, item.start, item.duration, input.mode, undefined, visitGroupId)) return { ok: false, error: conflictMessage(item) };
  }

  const geoFields = input.mode === "home" ? sanitizeGeoFields(input) : {};
  const buffers = await getAvailability(db);
  const include = { animal: { select: { species: true } }, client: { select: { phone: true, email: true } } } as const;
  let rows;
  try {
    rows = await db.$transaction(async (tx) => {
      await lockDay(tx, organizationIdOf(db), input.date);
      for (const item of planned) {
        if (await appointmentConflictIn(tx, input.date, item.start, item.duration, input.mode, buffers, undefined, visitGroupId)) return { conflict: item, created: [] };
      }
      const created = [];
      for (const item of planned) {
        created.push(await tx.appointment.create({
          data: {
            date: toDate(input.date),
            start: item.start,
            duration: item.duration,
            clientId: input.clientId ?? null,
            clientName: input.clientName,
            animalId: item.animalId ?? null,
            animalName: item.animalName,
            animalSpecies: item.animalSpecies ?? null,
            serviceName: item.serviceName,
            mode: dbMode[input.mode],
            location: input.location,
            postalCode: geoFields.postalCode ?? null,
            city: geoFields.city ?? null,
            latitude: geoFields.latitude ?? null,
            longitude: geoFields.longitude ?? null,
            price: item.price,
            status: dbStatus[input.status],
            notes: input.notes,
            visitGroupId,
            ...(input.status === "completed" ? { completedAt: new Date() } : {}),
          },
          include,
        }));
        if (input.status === "completed") await ensureConsultation(tx, created[created.length - 1].id);
      }
      return { conflict: null, created };
    });
  } catch (error) {
    if (isSlotUniqueConstraintError(error)) return { ok: false, error: "Un de ces créneaux vient d’être pris par un autre rendez-vous. Rien n’a été créé : choisissez une autre heure." };
    throw error;
  }
  if (rows.conflict) return { ok: false, error: conflictMessage(rows.conflict) };

  for (const row of rows.created) {
    await logAudit({ userId: user.id, action: "APPOINTMENT_CREATED", entityType: "Appointment", entityId: row.id, ...(visitGroupId ? { metadata: { visitGroupId } } : {}) });
  }
  revalidatePath("/dashboard");
  const created = rows.created;
  after(async () => {
    for (const row of created) await syncAppointmentToCalendars(row.organizationId, row.id, input.status === "cancelled" ? "cancel" : "upsert").catch(() => {});
  });

  return { ok: true, appointments: await withSectorVisits(db, created.map(toAppointment)) };
}

/** Une visite réduite à un seul rendez-vous n'en est plus une. */
async function dissolveLoneVisit(db: ScopedPrismaClient, visitGroupId: string): Promise<void> {
  const remaining = await db.appointment.findMany({ where: { visitGroupId, status: { not: "CANCELLED" } }, select: { id: true } });
  if (remaining.length <= 1) await db.appointment.updateMany({ where: { visitGroupId }, data: { visitGroupId: null } });
}

/** Les rendez-vous d'une visite (hors annulés), dans l'ordre. */
async function visitMembers(db: ScopedPrismaClient, visitGroupId: string) {
  return db.appointment.findMany({
    where: { visitGroupId, status: { not: "CANCELLED" } },
    orderBy: [{ date: "asc" }, { start: "asc" }],
    include: { animal: { select: { species: true } }, client: { select: { phone: true, email: true } } },
  });
}

/** Une visite vue comme un seul rendez-vous, pour un seul e-mail au client. */
function visitEmailSnapshot(members: Awaited<ReturnType<typeof visitMembers>>): AppointmentEmailSnapshot {
  const summary = visitSummary(members);
  const first = members[0];
  return { id: summary.id, date: toAppointment(first).date, start: summary.start, duration: summary.duration, mode: modeLabel[first.mode], location: first.location, animalName: summary.animalName, serviceName: summary.serviceName, animalCount: summary.animalCount };
}

export type RequestOptionState = "available" | "taken" | "past" | "outside-hours";
export type RequestOptionStatus = { id: string; date: string; start: string; rank: number; state: RequestOptionState };

/**
 * Où en est chaque horaire proposé par une demande (chantier C8) : libre,
 * pris depuis par un autre rendez-vous, passé, ou hors des horaires du
 * cabinet (ce qui n'empêche pas de le retenir : le professionnel décide).
 */
export async function getRequestOptionsAction(appointmentId: string): Promise<RequestOptionStatus[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const db = await currentDb();
  const request = await db.appointment.findUnique({ where: { id: appointmentId }, include: { slotOptions: { orderBy: { rank: "asc" } } } });
  if (!request || request.status !== "PENDING") return [];
  const availability = await getAvailability(db);
  const now = Date.now();
  const statuses: RequestOptionStatus[] = [];
  for (const option of request.slotOptions) {
    const date = option.date.toISOString().slice(0, 10);
    let state: RequestOptionState = "available";
    if (parisWallTimeToDate(date, option.start).getTime() <= now) state = "past";
    else if (await hasConflict(db, date, option.start, request.duration, request.mode, appointmentId)) state = "taken";
    else if (!fitsWithinOpenHours(getDayAvailability(parseDateIdToLocalNoon(date), availability).intervals, modeLabel[request.mode], timeToMinutes(option.start), request.duration)) state = "outside-hours";
    statuses.push({ id: option.id, date, start: option.start, rank: option.rank, state });
  }
  return statuses;
}

/**
 * Le professionnel retient l'un des horaires proposés : la demande devient
 * un rendez-vous confirmé à cet horaire, et tous ses horaires en option se
 * libèrent aussitôt. Revérifié sous verrou : un autre rendez-vous a pu être
 * posé entre-temps.
 */
export async function confirmRequestSlotAction(appointmentId: string, optionId: string): Promise<AppointmentActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Session expirée, merci de vous reconnecter." };
  const db = await currentDb();

  const request = await db.appointment.findUnique({ where: { id: appointmentId }, include: { slotOptions: true } });
  if (!request) return { ok: false, error: "Cette demande n'existe plus." };
  if (request.status !== "PENDING") return { ok: false, error: "Cette demande a déjà reçu une réponse." };
  const option = request.slotOptions.find((item) => item.id === optionId);
  if (!option) return { ok: false, error: "Cet horaire n’est plus proposé." };

  const dateId = option.date.toISOString().slice(0, 10);
  const taken = "Cet horaire vient d’être pris par un autre rendez-vous : retenez-en un autre.";
  if (parisWallTimeToDate(dateId, option.start).getTime() <= Date.now()) return { ok: false, error: "Cet horaire est passé : retenez-en un autre." };
  if (await hasConflict(db, dateId, option.start, request.duration, request.mode, appointmentId)) return { ok: false, error: taken };

  const buffers = await getAvailability(db);
  const include = { animal: { select: { species: true } }, client: { select: { phone: true, email: true } } } as const;
  let row;
  try {
    row = await db.$transaction(async (tx) => {
      for (const day of [...new Set([dateId, request.date.toISOString().slice(0, 10)])].sort()) await lockDay(tx, organizationIdOf(db), day);
      if (await appointmentConflictIn(tx, dateId, option.start, request.duration, request.mode, buffers, appointmentId)) return null;
      // Toutes les options, la retenue comprise : les autres créneaux se libèrent.
      await tx.appointmentSlotOption.deleteMany({ where: { appointmentId } });
      return tx.appointment.update({ where: { id: appointmentId }, data: { date: option.date, start: option.start, status: "CONFIRMED", reminderSentAt: null, reminderClaimedAt: null }, include });
    });
  } catch (error) {
    if (isSlotUniqueConstraintError(error)) return { ok: false, error: taken };
    throw error;
  }
  if (!row) return { ok: false, error: taken };

  await logAudit({ userId: user.id, action: "APPOINTMENT_STATUS_CHANGED", entityType: "Appointment", entityId: appointmentId, metadata: { status: "confirmed", chosenRank: option.rank, proposed: request.slotOptions.length } });
  revalidatePath("/dashboard");

  // Confirmation au client, avec l'événement d'agenda de l'horaire retenu.
  const snapshot: AppointmentEmailSnapshot = { id: row.id, date: toAppointment(row).date, start: row.start, duration: row.duration, mode: modeLabel[row.mode], location: row.location, animalName: row.animalName, serviceName: row.serviceName };
  await notifyAppointmentChange(db, request.clientId, "pending", "confirmed", false, snapshot);
  after(() => syncAppointmentToCalendars(row.organizationId, row.id, "upsert").catch(() => {}));

  return { ok: true, appointment: await withSectorVisit(db, toAppointment(row)) };
}

export type VisitActionResult = { ok: true; appointments: Appointment[] } | { ok: false; error: string };

/**
 * Déplacer toute une visite (chantier C6) : ses rendez-vous restent enchaînés
 * dans le même ordre, à partir de la nouvelle heure. Tout ou rien, sous le
 * verrou de la journée ; un seul e-mail au client pour la visite.
 */
export async function moveVisitAction(visitGroupId: string, date: string, start: string, notifyClient = false): Promise<VisitActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Session expirée, merci de vous reconnecter." };
  const db = await currentDb();
  if (!dateIdFormat.test(date) || !/^\d{2}:\d{2}$/.test(start)) return { ok: false, error: "Date ou heure invalide." };

  const members = await visitMembers(db, visitGroupId);
  if (members.length === 0) return { ok: false, error: "Cette visite n’existe plus." };
  const ids = members.map((member) => member.id);
  const starts = chainVisitStarts(timeToMinutes(start), members.map((member) => member.duration));
  if (starts[starts.length - 1] + members[members.length - 1].duration > 24 * 60) return { ok: false, error: "La visite déborderait sur le lendemain." };
  const planned = members.map((member, index) => ({ member, start: minutesToTime(starts[index]) }));
  const mode = modeLabel[members[0].mode];
  const conflictMessage = (name: string, at: string) => `Le rendez-vous ${deNom(name)} (${at}) chevaucherait un autre rendez-vous : la visite n’a pas été déplacée.`;

  for (const { member, start: at } of planned) {
    if (await hasConflict(db, date, at, member.duration, mode, ids, visitGroupId)) return { ok: false, error: conflictMessage(member.animalName, at) };
  }

  const buffers = await getAvailability(db);
  const include = { animal: { select: { species: true } }, client: { select: { phone: true, email: true } } } as const;
  let result;
  try {
    result = await db.$transaction(async (tx) => {
      // Les deux journées concernées, toujours dans le même ordre.
      for (const day of [...new Set([date, ...members.map((member) => member.date.toISOString().slice(0, 10))])].sort()) await lockDay(tx, organizationIdOf(db), day);
      for (const { member, start: at } of planned) {
        if (await appointmentConflictIn(tx, date, at, member.duration, mode, buffers, ids, visitGroupId)) return { conflict: { name: member.animalName, at }, updated: [] };
      }
      // L'index unique (date, heure de début) refuse deux rendez-vous à la même
      // heure, même un instant : on avance dans le sens du déplacement (vers
      // plus tard, le dernier d'abord), pour qu'aucun ne prenne la place d'un
      // autre de la visite qui ne l'a pas encore quittée.
      const later = members[0].date.toISOString().slice(0, 10) === date && timeToMinutes(planned[0].start) > timeToMinutes(members[0].start);
      const order = later ? [...planned].reverse() : planned;
      const updated = [];
      for (const { member, start: at } of order) {
        updated.push(await tx.appointment.update({ where: { id: member.id }, data: { date: toDate(date), start: at, reminderSentAt: null, reminderClaimedAt: null }, include }));
      }
      updated.sort((a, b) => a.start.localeCompare(b.start));
      return { conflict: null, updated };
    });
  } catch (error) {
    if (isSlotUniqueConstraintError(error)) return { ok: false, error: "Un de ces créneaux vient d’être pris : la visite n’a pas été déplacée." };
    throw error;
  }
  if (result.conflict) return { ok: false, error: conflictMessage(result.conflict.name, result.conflict.at) };

  for (const row of result.updated) await logAudit({ userId: user.id, action: "APPOINTMENT_UPDATED", entityType: "Appointment", entityId: row.id, metadata: { visitGroupId, moved: true } });
  revalidatePath("/dashboard");

  const moved = members[0].date.toISOString().slice(0, 10) !== date || members[0].start !== planned[0].start;
  const status = statusLabel[members[0].status];
  if (moved) await notifyAppointmentChange(db, members[0].clientId, status, status, true, visitEmailSnapshot(result.updated), { notifyMove: notifyClient === true });
  const updated = result.updated;
  after(async () => {
    for (const row of updated) await syncAppointmentToCalendars(row.organizationId, row.id, "upsert").catch(() => {});
  });
  return { ok: true, appointments: await withSectorVisits(db, updated.map(toAppointment)) };
}

/** Annuler toute une visite : ses rendez-vous restent dans l'historique, un seul e-mail au client. */
export async function cancelVisitAction(visitGroupId: string): Promise<VisitActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Session expirée, merci de vous reconnecter." };
  const db = await currentDb();
  const members = await visitMembers(db, visitGroupId);
  if (members.length === 0) return { ok: false, error: "Cette visite n’existe plus." };

  await db.$transaction(async (tx) => {
    for (const member of members) if (member.status === "COMPLETED") await undoCompletion(tx, member.id);
    await tx.appointment.updateMany({ where: { id: { in: members.map((member) => member.id) } }, data: { status: "CANCELLED" } });
  });
  for (const member of members) await logAudit({ userId: user.id, action: "APPOINTMENT_STATUS_CHANGED", entityType: "Appointment", entityId: member.id, metadata: { status: "cancelled", visitGroupId } });
  revalidatePath("/dashboard");

  await notifyAppointmentChange(db, members[0].clientId, statusLabel[members[0].status], "cancelled", false, visitEmailSnapshot(members));
  const rows = await db.appointment.findMany({ where: { id: { in: members.map((member) => member.id) } }, orderBy: { start: "asc" }, include: { animal: { select: { species: true } }, client: { select: { phone: true, email: true } } } });
  after(async () => {
    for (const row of rows) await syncAppointmentToCalendars(row.organizationId, row.id, "cancel").catch(() => {});
  });
  return { ok: true, appointments: await withSectorVisits(db, rows.map(toAppointment)) };
}

/**
 * Annuler un seul rendez-vous d'une visite : il la quitte (les autres
 * restent, sans recalcul), puis s'annule comme un rendez-vous seul.
 */
export async function cancelVisitMemberAction(id: string): Promise<AppointmentActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Session expirée, merci de vous reconnecter." };
  const db = await currentDb();
  const current = await db.appointment.findUnique({ where: { id }, select: { visitGroupId: true } });
  if (!current) return { ok: false, error: "Ce rendez-vous n'existe plus." };
  if (current.visitGroupId) {
    await db.appointment.update({ where: { id }, data: { visitGroupId: null } });
    await dissolveLoneVisit(db, current.visitGroupId);
  }
  return updateAppointmentStatusAction(id, "cancelled");
}

export async function updateAppointmentStatusAction(id: string, status: AppointmentStatus): Promise<AppointmentActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Session expirée, merci de vous reconnecter." };
  const db = await currentDb();

  const current = await db.appointment.findUnique({ where: { id } });
  if (!current) return { ok: false, error: "Ce rendez-vous n'existe plus." };

  if (status !== "cancelled" && await hasConflict(db, current.date.toISOString().slice(0, 10), current.start, current.duration, current.mode, id, current.visitGroupId)) {
    return { ok: false, error: "Impossible : un autre rendez-vous occupe déjà ce créneau." };
  }

  const include = { animal: { select: { species: true } }, client: { select: { phone: true, email: true } } } as const;
  if (current.status === "PENDING") {
    const options = await db.appointmentSlotOption.count({ where: { appointmentId: id } });
    // Plusieurs horaires proposés : « accepter » ne dit pas lequel.
    if (status === "confirmed" && options > 1) return { ok: false, error: "Cette demande propose plusieurs horaires : retenez celui qui vous convient." };
    // Refusée : ses horaires se libèrent.
    if (status === "cancelled" && options > 0) await db.appointmentSlotOption.deleteMany({ where: { appointmentId: id } });
  }
  let row;
  let consultationRemoved = false;
  if (status === "completed") {
    // Réaliser : le même cœur que le bouton « Consultation réalisée ».
    if (current.status === "PENDING") return { ok: false, error: COMPLETE_PENDING_ERROR };
    if (!(await markAppointmentCompleted(db, id)) && current.status !== "COMPLETED") return { ok: false, error: "Ce rendez-vous ne peut plus être marqué comme réalisé." };
    row = await db.appointment.findUniqueOrThrow({ where: { id }, include });
  } else if (current.status === "COMPLETED") {
    // Réalisé à tort (client absent) : la consultation créée est retirée.
    row = await db.$transaction(async (tx) => {
      consultationRemoved = await undoCompletion(tx, id);
      return tx.appointment.update({ where: { id }, data: { status: dbStatus[status] }, include });
    });
  } else {
    row = await db.appointment.update({ where: { id }, data: { status: dbStatus[status] }, include });
  }
  await logAudit({ userId: user.id, action: "APPOINTMENT_STATUS_CHANGED", entityType: "Appointment", entityId: id, metadata: consultationRemoved ? { status, consultationRemoved: true } : { status } });
  revalidatePath("/dashboard");

  // Email de suivi au client, best-effort. AUDIT-PRODUIT-2026-08-30.md,
  // finding P0 §3.
  const snapshot: AppointmentEmailSnapshot = { id: row.id, date: toAppointment(row).date, start: row.start, duration: row.duration, mode: modeLabel[row.mode], location: row.location, animalName: row.animalName, serviceName: row.serviceName };
  await notifyAppointmentChange(db, current.clientId, statusLabel[current.status], status, false, snapshot);

  after(() => syncAppointmentToCalendars(row.organizationId, row.id, status === "cancelled" ? "cancel" : "upsert").catch(() => {}));

  return { ok: true, appointment: await withSectorVisit(db, toAppointment(row)) };
}

export type SuggestedReminder = {
  clientId: string;
  animalId: string;
  /** Les relances réglées (2026-12), de la plus proche à la plus lointaine. */
  plan: PlannedFollowUp[];
};

export type CompleteAppointmentResult =
  | { ok: true; appointment: Appointment; suggestedReminder: SuggestedReminder | null }
  | { ok: false; error: string };


/**
 * "Terminer un rendez-vous" ≠ "rédiger un compte rendu" (décision assumée,
 * voir AUDIT-PRODUIT-2026-08-30.md §G1) : un seul clic, aucun formulaire.
 * Fait ce que rien d'autre dans l'application ne faisait jusqu'ici —
 * finding P0 §4 — en trois temps :
 *   1. statut → COMPLETED ;
 *   2. une ligne Consultation réelle (jamais écrite ailleurs dans le code
 *      applicatif avant ce chantier — seul prisma/seed.ts le faisait), sans
 *      résumé inventé (summary vide plutôt qu'un texte fictif) ;
 *   3. calcule (sans le créer) un rappel suggéré à partir de
 *      Service.suggestedReminder, pour que l'appelant propose "Programmer
 *      un rappel dans N mois ?" — l'utilisateur décide, ce n'est jamais
 *      automatique.
 */
export async function completeAppointmentAction(id: string): Promise<CompleteAppointmentResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Session expirée, merci de vous reconnecter." };
  const db = await currentDb();

  const current = await db.appointment.findUnique({ where: { id } });
  if (!current) return { ok: false, error: "Ce rendez-vous n'existe plus." };
  if (current.status === "PENDING") return { ok: false, error: COMPLETE_PENDING_ERROR };

  // Statut et consultation ensemble, une seule fois même sur un double clic.
  if (!(await markAppointmentCompleted(db, id))) {
    return { ok: false, error: "Ce rendez-vous ne peut plus être marqué comme réalisé." };
  }
  const row = await db.appointment.findUniqueOrThrow({ where: { id }, include: { animal: { select: { species: true } }, client: { select: { phone: true, email: true } } } });
  await logAudit({ userId: user.id, action: "APPOINTMENT_STATUS_CHANGED", entityType: "Appointment", entityId: id, metadata: { status: "completed" } });

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/clients");
  revalidatePath("/dashboard/statistiques");
  revalidatePath("/dashboard/agenda");
  revalidatePath("/dashboard/tournees");
  revalidatePath("/dashboard/carte");

  let suggestedReminder: SuggestedReminder | null = null;
  if (current.animalId && current.clientId) {
    // Correspondance best-effort par nom : serviceName reste un texte libre
    // dans le formulaire interne (item 16 de l'audit, pas encore un
    // `<select>` relié au catalogue), donc pas de FK stricte vers Service.
    // Relances réglées dans les paramètres ; la première suit la prestation.
    const plan = await followUpPlanFor(db, { date: current.date, serviceName: current.serviceName });
    if (plan.length > 0) suggestedReminder = { clientId: current.clientId, animalId: current.animalId, plan };
  }

  return { ok: true, appointment: await withSectorVisit(db, toAppointment(row)), suggestedReminder };
}

export type SwapAppointmentsResult = { ok: true } | { ok: false; error: string };

/**
 * Échange les heures de début de deux rendez-vous du même jour — jamais une
 * colonne d'ordre indépendante (mode tournée, phase 2b) : l'ordre affiché
 * dérive uniquement de `start`, la même source de vérité que l'agenda et la
 * détection de conflit. Revalide horaires d'ouverture, temps de trajet et
 * chevauchement avec les autres rendez-vous du jour exactement comme
 * saveAppointmentAction — un échange qui casserait l'un des deux est refusé
 * en bloc (aucune écriture partielle).
 */
export async function swapAppointmentTimesAction(appointmentIdA: string, appointmentIdB: string): Promise<SwapAppointmentsResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Session expirée, merci de vous reconnecter." };
  const db = await currentDb();

  if (appointmentIdA === appointmentIdB) return { ok: false, error: "Sélectionnez deux rendez-vous différents." };

  const [appointmentA, appointmentB] = await Promise.all([
    db.appointment.findUnique({ where: { id: appointmentIdA } }),
    db.appointment.findUnique({ where: { id: appointmentIdB } }),
  ]);
  if (!appointmentA || !appointmentB) return { ok: false, error: "Un des deux rendez-vous n'existe plus." };
  if (appointmentA.status === "CANCELLED" || appointmentA.status === "COMPLETED" || appointmentB.status === "CANCELLED" || appointmentB.status === "COMPLETED") {
    return { ok: false, error: "Un rendez-vous terminé ou annulé ne peut plus être déplacé." };
  }
  if (appointmentA.date.getTime() !== appointmentB.date.getTime()) {
    return { ok: false, error: "Les deux rendez-vous ne sont pas le même jour." };
  }

  const dateId = toLocalDateId(appointmentA.date);
  const [availability, sameDayOthers] = await Promise.all([
    getAvailability(),
    db.appointment.findMany({
      where: { date: appointmentA.date, status: { not: "CANCELLED" }, id: { notIn: [appointmentIdA, appointmentIdB] } },
      select: { start: true, duration: true, mode: true },
    }),
  ]);
  const { intervals } = getDayAvailability(parseDateIdToLocalNoon(dateId), availability);

  const planned = [
    { appointment: appointmentA, newStart: appointmentB.start },
    { appointment: appointmentB, newStart: appointmentA.start },
  ];

  for (const { appointment, newStart } of planned) {
    const mode = modeLabel[appointment.mode];
    const startMinutes = timeToMinutes(newStart);

    if (!fitsWithinOpenHours(intervals, mode, startMinutes, appointment.duration)) {
      return { ok: false, error: `« ${appointment.animalName} » ne tiendrait plus dans les horaires d'ouverture à ${newStart}. Échange refusé.` };
    }

    const conflictsWithOthers = sameDayOthers.some((other) =>
      conflictsWith({ start: startMinutes, duration: appointment.duration, mode: appointment.mode }, { start: timeToMinutes(other.start), duration: other.duration, mode: other.mode }, availability));
    if (conflictsWithOthers) {
      return { ok: false, error: `« ${appointment.animalName} » chevaucherait un autre rendez-vous à ${newStart}. Échange refusé.` };
    }
  }

  // Les deux nouveaux intervalles l'un contre l'autre (rarement en cause —
  // ils se croisent typiquement dans l'ordre inverse — mais jamais supposé).
  const [firstPlanned, secondPlanned] = planned;
  if (conflictsWith(
    { start: timeToMinutes(firstPlanned.newStart), duration: firstPlanned.appointment.duration, mode: firstPlanned.appointment.mode },
    { start: timeToMinutes(secondPlanned.newStart), duration: secondPlanned.appointment.duration, mode: secondPlanned.appointment.mode },
    availability,
  )) {
    return { ok: false, error: "Ces deux rendez-vous se chevaucheraient après l'échange. Échange refusé." };
  }

  // En 3 temps, jamais 2 : l'index unique partiel sur (date, start) est
  // vérifié immédiatement après chaque instruction (non différé), pas à la
  // validation de la transaction. Écrire directement A→heure de B pendant
  // que B occupe encore cette heure violerait la contrainte avant que B
  // n'ait pu se libérer — une valeur temporaire, unique par construction
  // (dérivée de l'id), sert de case vide intermédiaire.
  const temporaryStart = `swap:${appointmentIdA}`;
  await db.$transaction([
    db.appointment.update({ where: { id: appointmentIdA }, data: { start: temporaryStart } }),
    db.appointment.update({ where: { id: appointmentIdB }, data: { start: appointmentA.start } }),
    db.appointment.update({ where: { id: appointmentIdA }, data: { start: appointmentB.start } }),
  ]);

  await logAudit({ userId: user.id, action: "APPOINTMENT_UPDATED", entityType: "Appointment", entityId: appointmentIdA, metadata: { swappedWith: appointmentIdB } });

  revalidatePath("/dashboard/agenda");
  revalidatePath("/dashboard/tournees");
  revalidatePath("/dashboard/carte");
  revalidatePath("/dashboard");

  after(() => {
    syncAppointmentToCalendars(appointmentA.organizationId, appointmentIdA, "upsert").catch(() => {});
    syncAppointmentToCalendars(appointmentB.organizationId, appointmentIdB, "upsert").catch(() => {});
  });

  return { ok: true };
}

export type PublicBookingInput = {
  /**
   * Demande à plusieurs horaires (chantier C8) : 2 ou 3, par ordre de
   * préférence, si le cabinet le permet. Le premier est aussi `date`/`start`.
   */
  slots?: Array<{ date: string; start: string }>;
  // Référence vers une prestation existante : le prix, la durée et le nom
  // affiché sont toujours relus depuis getPublicServices() côté serveur,
  // jamais acceptés tels quels depuis le client (cf. doc Next.js sur les
  // Server Actions : « send a reference, re-read the rest from a trusted
  // source »). date/start/mode/serviceId/clientName/animalName sont validés
  // par publicBookingCoreSchema (src/lib/booking-validation.ts).
  serviceId: string;
  date: string;
  start: string;
  clientName: string;
  animalName: string;
  mode: AppointmentMode;
  location: string;
  notes: string;
  // Horodatage (Date.now() côté client) pris au montage du tunnel : sert de
  // signal anti-bot best-effort (délai minimum de remplissage), combiné au
  // rate limiting. Absent → traité comme suspect.
  bookingStartedAt?: number;
  // Issues de l'autocomplétion d'adresse (Géoplateforme IGN) pour un
  // rendez-vous à domicile ; absentes pour le cabinet ou une saisie
  // manuelle. Toujours revalidées ci-dessous avant écriture : ce sont des
  // données saisies/relayées côté client, jamais garanties valides.
  postalCode?: string;
  city?: string;
  inseeCode?: string;
  latitude?: number;
  longitude?: number;
  // Coordonnées et animal saisis sur la page de réservation publique, utilisés
  // pour rattacher la demande à une fiche Client/Animal réelle (voir
  // findOrCreateClientAndAnimal). Comme les champs géocodés ci-dessus, jamais
  // garantis valides côté serveur : revalidés avant toute écriture.
  ownerFirstName?: string;
  ownerLastName?: string;
  ownerPhone?: string;
  ownerEmail?: string;
  ownerAddress?: string;
  ownerCity?: string;
  animalSpecies?: string;
  animalBreed?: string;
  animalBirthDate?: string;
  animalBirthDateApproximate?: boolean;
};

export type PublicBookingResult = { ok: true; id: string } | { ok: false; error: string };

/**
 * Les champs géocodés sont un bonus (carte, tournées, distances futures) :
 * une valeur absente ou mal formée ne doit jamais faire échouer la demande
 * de rendez-vous, elle est simplement ignorée (stockée à null).
 */
const geoFieldsSchema = z.object({
  postalCode: z.string().regex(/^\d{5}$/).optional(),
  city: z.string().trim().min(1).max(200).optional(),
  inseeCode: z.string().regex(/^(\d{2}|2[AB])\d{3}$/i).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

type GeoFieldsInput = { postalCode?: string; city?: string; inseeCode?: string; latitude?: number; longitude?: number };

function sanitizeGeoFields(input: GeoFieldsInput) {
  const parsed = geoFieldsSchema.safeParse({
    postalCode: input.postalCode,
    city: input.city,
    inseeCode: input.inseeCode,
    latitude: input.latitude,
    longitude: input.longitude,
  });
  return parsed.success ? parsed.data : {};
}

const ownerFieldsSchema = z.object({
  firstName: z.string().trim().min(1).max(200).optional(),
  lastName: z.string().trim().min(1).max(200).optional(),
  phone: z.string().trim().min(1).max(50).optional(),
  email: z.string().trim().toLowerCase().email().max(320).optional(),
  address: z.string().trim().max(500).optional(),
  city: z.string().trim().max(200).optional(),
});

const animalFieldsSchema = z.object({
  species: z.enum(["Chien", "Chat", "Cheval", "NAC", "Petit ruminant"]).optional(),
  breed: z.string().trim().max(200).optional(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  birthDateApproximate: z.boolean().optional(),
});

function sanitizeOwnerFields(input: PublicBookingInput) {
  const parsed = ownerFieldsSchema.safeParse({
    firstName: input.ownerFirstName,
    lastName: input.ownerLastName,
    phone: input.ownerPhone,
    email: input.ownerEmail,
    address: input.ownerAddress,
    city: input.ownerCity,
  });
  return parsed.success ? parsed.data : {};
}

function sanitizeAnimalFields(input: PublicBookingInput) {
  const parsed = animalFieldsSchema.safeParse({
    species: input.animalSpecies,
    breed: input.animalBreed,
    birthDate: input.animalBirthDate,
    birthDateApproximate: input.animalBirthDateApproximate,
  });
  return parsed.success ? parsed.data : {};
}

/**
 * Rattache la demande de réservation publique à une vraie fiche Client/Animal
 * plutôt que de laisser ces informations se perdre dans les seuls champs
 * texte de l'Appointment (clientName/animalName). Recherche du client par
 * email (insensible à la casse) pour éviter les doublons d'une réservation à
 * l'autre ; l'animal est recherché par nom au sein de ce client. Best-effort
 * uniquement : une donnée manquante ou invalide fait renoncer à la
 * création/liaison plutôt que d'échouer la demande de rendez-vous.
 */
type FindOrCreateResult = { clientId: string | null; animalId: string | null; createdClientId: string | null; createdAnimalId: string | null };

async function findOrCreateClientAndAnimal(db: ScopedPrismaClient, input: PublicBookingInput): Promise<FindOrCreateResult> {
  try {
    const owner = sanitizeOwnerFields(input);
    if (!owner.email || !owner.firstName || !owner.lastName) {
      return { clientId: null, animalId: null, createdClientId: null, createdAnimalId: null };
    }

    // L'e-mail ET le nom (RGPD-16) : avec l'e-mail seul, quiconque tapait
    // l'adresse d'un autre client rangeait sa demande — et son texte libre —
    // dans la fiche de cet autre, qu'il sortait au passage des archives.
    // Sans correspondance complète, une nouvelle fiche est créée ; le
    // professionnel rapproche les doublons s'il y a lieu.
    let client = await db.client.findFirst({
      where: { email: { equals: owner.email, mode: "insensitive" }, lastName: { equals: owner.lastName, mode: "insensitive" } },
    });
    let createdClientId: string | null = null;
    // Un client archivé qui réserve de nouveau revient dans la liste
    // (chantier C5) : il est de nouveau un client.
    if (client?.archivedAt) {
      client = await db.client.update({ where: { id: client.id }, data: { archivedAt: null } });
      await logAudit({ action: "CLIENT_RESTORED", entityType: "Client", entityId: client.id, organizationId: organizationIdOf(db), metadata: { source: "public_booking" } });
    }
    if (!client) {
      client = await db.client.create({
        data: {
          firstName: owner.firstName,
          lastName: owner.lastName,
          phone: owner.phone ?? "",
          email: owner.email,
          city: owner.city ?? "",
          address: owner.address ?? "",
        },
      });
      createdClientId = client.id;
    }

    const animalName = input.animalName.trim();
    if (!animalName) {
      return { clientId: client.id, animalId: null, createdClientId, createdAnimalId: null };
    }

    let animal = await db.animal.findFirst({
      where: { clientId: client.id, name: { equals: animalName, mode: "insensitive" } },
    });
    let createdAnimalId: string | null = null;

    if (!animal) {
      const animalFields = sanitizeAnimalFields(input);
      const species = animalFields.species ?? "Chien";
      const birthDate = animalFields.birthDate ? new Date(`${animalFields.birthDate}T00:00:00.000Z`) : null;
      const birthDateApproximate = animalFields.birthDateApproximate ?? false;
      const ageLabel = computeAgeLabel({ date: animalFields.birthDate ?? "", approximate: birthDateApproximate }) ?? "";

      animal = await db.animal.create({
        data: {
          clientId: client.id,
          name: animalName,
          species,
          breed: animalFields.breed ?? "",
          age: ageLabel,
          birthDate,
          birthDateApproximate,
          weight: "",
          sex: "",
          avatar: avatarForSpecies(species),
          avatarBackground: avatarBackgroundFor(`${client.id}-${animalName}`),
          history: "",
          conditions: "",
          treatments: "",
          notes: "",
        },
      });
      createdAnimalId = animal.id;
    }

    return { clientId: client.id, animalId: animal.id, createdClientId, createdAnimalId };
  } catch {
    return { clientId: null, animalId: null, createdClientId: null, createdAnimalId: null };
  }
}

/**
 * Nettoyage best-effort de la fiche Client/Animal qu'on vient de créer si la
 * création du rendez-vous échoue juste après (AUDIT_COMPLET.md P2-21) —
 * uniquement les enregistrements réellement créés par cet appel, jamais une
 * fiche préexistante trouvée par email/nom. Un échec de suppression ne doit
 * jamais empêcher de répondre à l'utilisateur : l'orphelin resterait alors,
 * mais inoffensif (déjà le statu quo avant cette correction).
 */
async function cleanupOrphanedClientAndAnimal(db: ScopedPrismaClient, result: FindOrCreateResult): Promise<void> {
  try {
    if (result.createdAnimalId) await db.animal.delete({ where: { id: result.createdAnimalId } });
    if (result.createdClientId) await db.client.delete({ where: { id: result.createdClientId } });
  } catch {
    // Best-effort : voir la note ci-dessus.
  }
}

// Une demande de rendez-vous n'est pas un geste anodin qu'on répète des
// dizaines de fois par minute : ces limites laissent large place à un
// visiteur qui recommence après un créneau pris entre-temps, tout en
// bornant fortement le débit d'un script. Même schéma que le login
// (src/lib/auth/actions.ts) : clé par IP en plus de la clé par email, pour
// ne pas dépendre uniquement d'un champ que le client contrôle.
const bookingIpMaxAttempts = 8;
const bookingIpWindowMs = 15 * 60 * 1000;
const bookingEmailMaxAttempts = 5;
const bookingEmailWindowMs = 60 * 60 * 1000;
/** Demandes en ligne en attente qu'un cabinet peut recevoir sur 24 h (SEC-17). */
const bookingDailyRequestCap = 30;

/**
 * Point d'entrée public (appelé depuis /reserver, sans session) : crée une
 * demande de rendez-vous PENDING directement en base, avec la même
 * vérification de conflit que côté dashboard, pour qu'un client ne puisse
 * jamais réserver un créneau déjà pris — cabinet ou domicile confondus.
 *
 * Comme le rappelle la documentation Next.js sur les Server Actions, ce
 * point d'entrée est une route POST atteignable par quiconque peut envoyer
 * la même requête, pas seulement par le tunnel de réservation : chaque champ
 * est donc revalidé ici, et le prix n'est jamais accepté tel quel depuis le
 * client — il est entièrement recalculé à partir de la prestation réelle.
 */
export async function submitPublicBookingAction(slug: string, input: PublicBookingInput): Promise<PublicBookingResult> {
  const genericRetryError = "Impossible de traiter cette demande pour le moment. Merci de réessayer dans quelques instants.";

  const ip = await requestIp();
  const ownerEmail = (input.ownerEmail ?? "").trim().toLowerCase();
  const ipKey = rateLimitKey("public-booking:ip", ip ?? "");
  const emailKey = ownerEmail ? rateLimitKey("public-booking:email", ownerEmail) : "";
  if (
    await isRateLimited(ipKey, bookingIpMaxAttempts, bookingIpWindowMs)
    || (emailKey && await isRateLimited(emailKey, bookingEmailMaxAttempts, bookingEmailWindowMs))
  ) {
    return { ok: false, error: "Trop de demandes envoyées récemment. Merci de réessayer dans quelques minutes." };
  }
  await recordAttempt(ipKey);
  if (emailKey) await recordAttempt(emailKey);

  // Signal anti-bot best-effort : un envoi plus rapide que le temps humain
  // plausible pour remplir le tunnel est traité comme suspect, avec un
  // message générique plutôt qu'une explication qui renseignerait un bot sur
  // la défense en place.
  if (!passesMinimumFillTime(input.bookingStartedAt, Date.now())) {
    return { ok: false, error: genericRetryError };
  }

  // Le cabinet est celui du lien suivi par le visiteur : la demande ne peut
  // atterrir que là, quoi qu'elle contienne par ailleurs.
  const db = await dbForSlug(slug);
  if (!db) return { ok: false, error: "Ce lien de réservation n’existe plus." };

  // Plafond par cabinet (SEC-17) : les limites par adresse IP ou e-mail se
  // contournent en en changeant ; un script pouvait saturer l'agenda de
  // fausses demandes. On compte les demandes réellement en attente reçues
  // sur 24 h, pas les tentatives : un robot qui échoue n'empêche pas les
  // vrais clients de réserver.
  const recentRequests = await db.appointment.count({ where: { status: "PENDING", createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } });
  if (recentRequests >= bookingDailyRequestCap) {
    return { ok: false, error: "Ce cabinet a reçu beaucoup de demandes aujourd’hui. Merci de le contacter directement." };
  }

  const parsedCore = publicBookingCoreSchema.safeParse(input);
  if (!parsedCore.success) {
    return { ok: false, error: "Demande invalide. Merci de recommencer depuis le début du formulaire." };
  }
  // Un horaire, ou jusqu'à 3 proposés (C8) : le premier tient le rendez-vous
  // tant que le professionnel n'a pas choisi.
  const slots = requestedSlots({ date: parsedCore.data.date, start: parsedCore.data.start, slots: input.slots });
  if (!slots) return { ok: false, error: "Demande invalide. Merci de recommencer depuis le début du formulaire." };
  const core = { ...parsedCore.data, date: slots[0].date, start: slots[0].start };
  const multiple = slots.length > 1;
  const slotLabel = (slot: { date: string; start: string }) => `${formatBookingDateLabels(slot.date).fullLabel} à ${slot.start}`;
  const unavailable = (slot: { date: string; start: string }, fallback: string) => (multiple ? `L’horaire du ${slotLabel(slot)} n’est plus disponible. Merci d’en choisir un autre.` : fallback);

  // Même fenêtre que celle réellement proposée par getPublicScheduleAction
  // (src/lib/public-schedule.ts) : demain (au fuseau du praticien, pas celui
  // du serveur) jusqu'à 90 jours plus tard. Recalculée ici plutôt que
  // transmise par le client, pour ne jamais faire confiance à une date de
  // référence envoyée depuis le navigateur.
  const startId = await getBookingWindowStartId();
  const limitDate = parseDateIdToLocalNoon(startId);
  limitDate.setDate(limitDate.getDate() + BOOKING_WINDOW_DAYS - 1);
  const limitId = toLocalDateId(limitDate);
  for (const slot of slots) {
    if (!isBookingDateAcceptable(slot.date, startId, limitId)) {
      return { ok: false, error: unavailable(slot, "Cette date n’est plus disponible. Merci de choisir une date à venir.") };
    }
  }

  const services = await getPublicServices(db);
  const service = findServiceById(services, core.serviceId);
  if (!service) {
    return { ok: false, error: "Cette prestation n’est plus disponible. Merci de recommencer depuis le début du formulaire." };
  }
  if (!isModeAvailableForService(service, core.mode)) {
    return { ok: false, error: "Ce mode de consultation n’est plus proposé pour cette prestation." };
  }

  // Fermeture manuelle Cabinet/Domicile (badges du tableau de bord) :
  // revérifiée ici, jamais seulement affichée côté client — c'est le point
  // que submitPublicBookingAction ignorait avant ce correctif
  // (AUDIT-PRODUIT-2026-08-30.md, finding P0 en tête).
  const professional = await getBusinessProfile(db);
  // Le mode doit d'abord être pratiqué. Non pratiqué n'est pas « fermé » :
  // la demande ne vient pas de la page publique, qui ne le propose pas.
  const modeIsPracticed = core.mode === "cabinet" ? hasCabinet(professional.practiceMode) : visitsHomes(professional.practiceMode);
  if (!modeIsPracticed) {
    return { ok: false, error: "Ce mode de consultation n’est pas proposé. Merci de recommencer votre demande." };
  }
  const modeIsManuallyOpen = core.mode === "cabinet" ? professional.cabinetAvailable : professional.homeAvailable;
  if (!modeIsManuallyOpen) {
    return { ok: false, error: "Ce mode de consultation est temporairement fermé aux réservations. Merci de choisir l’autre mode ou de réessayer plus tard." };
  }

  // Le créneau doit tenir dans une plage ouverte pour ce mode, ce jour-là,
  // hors créneaux bloqués. La page publique ne propose que ceux-là ; une
  // requête envoyée directement n'y est pas tenue.
  const availability = await getAvailability(db);
  // Plusieurs horaires seulement si le cabinet l'a permis : une requête
  // envoyée directement n'y échappe pas.
  if (multiple && !availability.allowMultipleSlotRequests) {
    return { ok: false, error: "Ce cabinet ne propose pas de réserver sur plusieurs horaires. Merci de n’en choisir qu’un." };
  }
  const geoFields = sanitizeGeoFields(input);
  // Secteurs d'intervention publiés : mêmes règles que la page publique
  // (getPublicScheduleAction), rejouées ici avec l'adresse envoyée.
  const interventions = core.mode === "home" && (await moduleOpenFor(db, "TOURS")) ? await getPlannedInterventions(db, { publishedOnly: true }) : [];
  const weekdayOf = (dateId: string) => weekdayLabelFor(parseDateIdToLocalNoon(dateId));
  let addressPoint: Point | null = geoFields.latitude != null && geoFields.longitude != null ? { lat: geoFields.latitude, lng: geoFields.longitude } : null;
  const touchesExclusive = interventions.some((item) => item.policy === "EXCLUSIVE" && slots.some((slot) => interventionOccursOn(item, slot.date, weekdayOf(slot.date))));
  if (touchesExclusive) {
    // Une plage exclusive ne se fie pas à la position envoyée par le
    // navigateur, qu'une requête trafiquée pourrait placer dans le secteur :
    // l'adresse est géocodée ici, et seule une position précise compte.
    const located = await geocodeClientAddress({ address: core.location, city: geoFields.city ?? "", postalCode: geoFields.postalCode ?? null });
    addressPoint = located && located.precision !== "CITY" ? { lat: located.latitude, lng: located.longitude } : null;
  }
  const sectors = { interventions, address: addressPoint };
  for (const slot of slots) {
    const { intervals } = getDayAvailability(parseDateIdToLocalNoon(slot.date), availability, sectors);
    if (!fitsWithinOpenHours(intervals, core.mode, timeToMinutes(slot.start), service.duration)
      || await blockedSlotConflictIn(db, slot.date, slot.start, service.duration)) {
      const startMinutes = timeToMinutes(slot.start);
      const exclusiveHere = interventions.some((item) => item.policy === "EXCLUSIVE"
        && interventionOccursOn(item, slot.date, weekdayOf(slot.date))
        && timeToMinutes(item.start) < startMinutes + service.duration && startMinutes < timeToMinutes(item.end));
      return { ok: false, error: unavailable(slot, exclusiveHere
        ? "Ce créneau est réservé aux adresses d’un secteur précis, et la vôtre n’en fait pas partie. Merci d’en choisir un autre."
        : "Ce créneau n’est pas disponible. Merci d’en choisir un autre.") };
    }
    if (await hasConflict(db, slot.date, slot.start, service.duration, core.mode)) {
      return { ok: false, error: unavailable(slot, "Ce créneau vient d’être réservé par quelqu’un d’autre. Merci d’en choisir un autre.") };
    }
  }

  const animalFields = sanitizeAnimalFields(input);
  const intervention = core.mode === "home"
    ? interventionForSlot(interventions, core.date, weekdayOf(core.date), timeToMinutes(core.start), service.duration, addressPoint)
    : null;
  const clientAndAnimal = await findOrCreateClientAndAnimal(db, input);
  const { clientId, animalId } = clientAndAnimal;

  // Zones réellement configurées par le praticien (Tournées/Zones), et non
  // plus des données de démonstration figées — AUDIT_COMPLET.md P2-22.
  const zones = await getPublicZones(db);
  const price = computeTotalPrice(service, core.mode, zones, geoFields.postalCode, geoFields.city);

  let row;
  try {
    // Réservation publique : pas de session, donc pas encore de client
    // cloisonné — le cabinet sera résolu par le slug à la phase 3.
    row = await db.$transaction(async (tx) => {
      // Toutes les journées concernées, toujours dans le même ordre : deux
      // demandes qui se croisent ne s'attendent jamais l'une l'autre.
      for (const day of [...new Set(slots.map((slot) => slot.date))].sort()) await lockDay(tx, organizationIdOf(db), day);
      // Rejouée sous verrou : une demande concurrente a pu être enregistrée
      // depuis la vérification du haut (voir withSlotLock).
      for (const slot of slots) {
        if (await appointmentConflictIn(tx, slot.date, slot.start, service.duration, core.mode, availability)) return null;
      }
      const created = await tx.appointment.create({
      data: {
        clientId,
        animalId,
        date: toDate(core.date),
        start: core.start,
        duration: service.duration,
        clientName: core.clientName,
        animalName: core.animalName,
        animalSpecies: animalFields.species ?? null,
        serviceName: service.name,
        mode: dbMode[core.mode],
        location: core.location,
        postalCode: geoFields.postalCode ?? null,
        city: geoFields.city ?? null,
        inseeCode: geoFields.inseeCode ?? null,
        latitude: geoFields.latitude ?? null,
        longitude: geoFields.longitude ?? null,
        price,
        status: "PENDING",
        notes: core.notes,
        interventionId: intervention?.id ?? null,
      },
      });
      // Les horaires proposés, verrouillés jusqu'au choix du professionnel.
      if (multiple) {
        await tx.appointmentSlotOption.createMany({
          data: slots.map((slot, index) => ({ appointmentId: created.id, date: toDate(slot.date), start: slot.start, rank: index + 1 })),
        });
      }
      return created;
    });
  } catch (error) {
    if (isSlotUniqueConstraintError(error)) {
      await cleanupOrphanedClientAndAnimal(db, clientAndAnimal);
      return { ok: false, error: "Ce créneau vient d’être réservé par quelqu’un d’autre. Merci d’en choisir un autre." };
    }
    throw error;
  }
  if (!row) {
    // Même nettoyage que pour l'index unique : la fiche créée pour cette
    // demande ne doit pas survivre à son refus.
    await cleanupOrphanedClientAndAnimal(db, clientAndAnimal);
    return { ok: false, error: "Ce créneau vient d’être réservé par quelqu’un d’autre. Merci d’en choisir un autre." };
  }

  await logAudit({ action: "APPOINTMENT_CREATED", entityType: "Appointment", entityId: row.id, metadata: { source: "public_booking" } });
  revalidatePath("/dashboard");

  // Best-effort : la demande est déjà enregistrée en base à ce stade, un
  // échec d'envoi ne doit jamais faire échouer la réponse à l'utilisateur.
  // Les deux emails sont indépendants l'un de l'autre, envoyés en parallèle
  // plutôt que l'un après l'autre. `professional` déjà chargé plus haut pour
  // la vérification de fermeture manuelle.
  const dateLabel = formatBookingDateLabels(core.date).fullLabel;
  const modeLabelText = core.mode === "cabinet" ? "Au cabinet" : "À domicile";
  const locationLabel = core.mode === "home" ? core.location : "";
  const reference = formatBookingReference(row.id);

  // Au client : photo, nom et couleurs du professionnel (ne lève jamais).
  const identity = input.ownerEmail ? await emailIdentityOf(db, professional) : undefined;
  const emailResults = await Promise.allSettled([
    input.ownerEmail
      ? getEmailProvider().send({
          to: input.ownerEmail,
          ...bookingRequestClientTemplate({
            identity,
            clientFirstName: input.ownerFirstName?.trim() || core.clientName,
            animalName: core.animalName,
            serviceName: service.name,
            dateLabel,
            time: core.start,
            modeLabel: modeLabelText,
            locationLabel,
            professionalFirstName: professional.firstName,
            professionalCompany: professional.company,
            professionalPhone: professional.phone,
            totalPrice: price,
            reference,
            ...(multiple ? { slotLabels: slots.map(slotLabel) } : {}),
          }),
          replyTo: professionalReplyTo(professional),
        })
      : Promise.resolve(),
    getEmailProvider().send({
      to: professional.email,
      // Répondre à la notification écrit directement au client qui a réservé.
      replyTo: input.ownerEmail?.trim() ? { email: input.ownerEmail.trim(), name: core.clientName } : undefined,
      ...bookingRequestProfessionalTemplate({
        professionalFirstName: professional.firstName,
        clientName: core.clientName,
        clientPhone: input.ownerPhone ?? "",
        clientEmail: input.ownerEmail ?? "",
        animalName: core.animalName,
        animalSpecies: animalFields.species ?? "",
        serviceName: service.name,
        dateLabel,
        time: core.start,
        modeLabel: modeLabelText,
        locationLabel,
        notes: core.notes,
        ...(multiple ? { slotLabels: slots.map(slotLabel) } : {}),
      }),
    }),
  ]);
  for (const result of emailResults) {
    if (result.status === "rejected") console.error("Échec de l'envoi d'un email de confirmation de réservation :", result.reason);
  }

  // Diffusion vers les calendriers externes connectés (voir saveAppointmentAction) :
  // dès la demande, même encore en attente de confirmation — elle occupe déjà
  // le créneau (hasConflict la traite comme telle), Google doit refléter la
  // même réalité.
  after(() => syncAppointmentToCalendars(row.organizationId, row.id, "upsert").catch(() => {}));

  return { ok: true, id: row.id };
}

export type { OccupiedInterval } from "@/lib/booking-validation";

/** Créneaux occupés par jour, et les tampons à appliquer autour des rendez-vous. */
export type OccupiedSlots = { buffers: AppointmentBuffers; byDate: Record<string, OccupiedInterval[]> };

// Lecture légitime plusieurs fois par session de réservation (chargement
// initial de la fenêtre de 90 jours, revalidation au choix d'une date,
// revalidation juste avant la soumission) — seuil large pour ne jamais
// gêner un vrai visiteur, tout en bornant le scraping/DoS léger signalé par
// l'audit (P2-15).
const occupiedSlotsMaxAttempts = 60;
const occupiedSlotsWindowMs = 5 * 60 * 1000;

/**
 * Lecture publique (sans session) des créneaux déjà occupés sur une période :
 * ne renvoie que date + horaire + durée, jamais l'identité du client, pour
 * alimenter le calendrier de réservation sans exposer de données
 * personnelles. Renvoie de vrais intervalles (pas seulement l'heure de
 * départ) pour que le client puisse calculer les mêmes recouvrements que
 * hasConflict() côté serveur, plutôt qu'une égalité stricte sur l'heure de
 * départ — voir intervalsOverlap (src/lib/booking-validation.ts). Les
 * créneaux bloqués par le praticien (BlockedSlot) sont inclus comme un seul
 * intervalle par plage, plutôt que découpés en repères de 15 min.
 *
 * Les rendez-vous gardent leur durée réelle et leur mode : le trajet et la
 * pause s'appliquent ensuite des deux côtés (isSlotFree), avec les tampons
 * renvoyés à côté.
 */
export async function getOccupiedSlotsAction(slug: string | null, fromDateId: string, toDateId: string): Promise<OccupiedSlots> {
  const ip = await requestIp();
  const occupiedKey = rateLimitKey("occupied-slots:ip", ip ?? "");
  if (await isRateLimited(occupiedKey, occupiedSlotsMaxAttempts, occupiedSlotsWindowMs)) {
    throw new Error("Trop de requêtes. Merci de réessayer dans quelques instants.");
  }
  await recordAttempt(occupiedKey);

  // Deux appelants : la page publique, qui désigne son cabinet par le lien
  // suivi, et la fenêtre de rendez-vous du praticien, qui est connecté.
  const db = slug === null ? await currentDb() : await dbForSlug(slug);
  const empty: OccupiedSlots = { buffers: { travelBuffer: 0, breakAfterAppointment: 0 }, byDate: {} };
  if (!db) return empty;
  if (!dateIdFormat.test(fromDateId) || !dateIdFormat.test(toDateId)) return empty;

  // Un visiteur ne voit que la fenêtre de réservation (SEC-16) : sans
  // borne, n'importe qui reconstituait l'emploi du temps du professionnel,
  // passé et futur, sur des années.
  if (slug !== null) {
    const startId = await getBookingWindowStartId();
    const limit = parseDateIdToLocalNoon(startId);
    limit.setDate(limit.getDate() + BOOKING_WINDOW_DAYS - 1);
    const limitId = toLocalDateId(limit);
    if (fromDateId < startId) fromDateId = startId;
    if (toDateId > limitId) toDateId = limitId;
    if (fromDateId > toDateId) return empty;
  }

  const range = { gte: toDate(fromDateId), lte: new Date(`${toDateId}T23:59:59.999Z`) };

  const [appointmentRows, optionRows, blockedRows, availability] = await Promise.all([
    db.appointment.findMany({ where: { status: { not: "CANCELLED" }, date: range }, select: { date: true, start: true, duration: true, mode: true } }),
    db.appointmentSlotOption.findMany({ where: { date: range, appointment: { status: "PENDING" } }, select: { date: true, start: true, appointment: { select: { duration: true, mode: true } } } }),
    db.blockedSlot.findMany({ where: { date: range }, select: { date: true, startTime: true, endTime: true } }),
    getAvailability(db),
  ]);

  const result: Record<string, OccupiedInterval[]> = {};
  for (const row of appointmentRows) {
    const id = row.date.toISOString().slice(0, 10);
    (result[id] ??= []).push({ start: row.start, duration: row.duration, mode: row.mode });
  }
  // Horaires verrouillés par une demande en attente (C8) : occupés, sans dire par qui.
  for (const row of optionRows) {
    const id = row.date.toISOString().slice(0, 10);
    (result[id] ??= []).push({ start: row.start, duration: row.appointment.duration, mode: row.appointment.mode });
  }
  for (const row of blockedRows) {
    const id = row.date.toISOString().slice(0, 10);
    const duration = timeToMinutes(row.endTime) - timeToMinutes(row.startTime);
    (result[id] ??= []).push({ start: row.startTime, duration });
  }

  // Périodes occupées Google (étape 9 du chantier calendrier) : mêmes
  // intervalles, fusionnés ici pour que le calcul de créneaux (interne comme
  // public) les traite exactement comme un rendez-vous ou un blocage — sans
  // rien changer côté appelant (schedule-step.tsx). Best-effort : une panne
  // Google ne doit jamais faire échouer cette lecture.
  const googleBusyPeriods = await getGoogleBusyPeriods(organizationIdOf(db), `${fromDateId}T00:00:00.000Z`, `${toDateId}T23:59:59.999Z`);
  for (const [id, intervals] of Object.entries(mapBusyPeriodsToOccupiedIntervals(googleBusyPeriods))) {
    (result[id] ??= []).push(...intervals);
  }

  return { buffers: { travelBuffer: availability.travelBuffer, breakAfterAppointment: availability.breakAfterAppointment }, byDate: result };
}

/** Fiche existante à laquelle une demande en ligne semble appartenir (option C, chantier 6). */
export type RequestClientMatch = { id: string; name: string; city: string; reason: DuplicateReason; archived: boolean };

/**
 * Une demande en ligne crée une nouvelle fiche quand l'e-mail ET le nom ne
 * correspondent pas tous deux à une fiche (RGPD-16). Ici, le professionnel
 * voit si cette nouvelle fiche ressemble à un client déjà connu (même
 * e-mail, ou même téléphone et nom, ou nom presque identique) : c'est lui
 * qui décide de rattacher, jamais la page publique.
 */
export async function requestClientMatchesAction(appointmentId: string): Promise<RequestClientMatch[]> {
  const user = await getCurrentUser();
  if (!user || typeof appointmentId !== "string") return [];
  const db = await currentDb();
  const appointment = await db.appointment.findUnique({
    where: { id: appointmentId },
    select: { status: true, client: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, city: true } } },
  });
  if (appointment?.status !== "PENDING" || !appointment.client) return [];
  const candidates = await db.client.findMany({ select: { id: true, firstName: true, lastName: true, email: true, phone: true, city: true, archivedAt: true } });
  return findDuplicates(appointment.client, candidates, appointment.client.id).map(({ client, reason }) => ({
    id: client.id,
    name: `${client.firstName} ${client.lastName}`.trim(),
    city: client.city,
    reason,
    archived: client.archivedAt !== null,
  }));
}

/**
 * « Rattacher » : la fiche de la demande est fusionnée dans la fiche choisie
 * (client-merge.ts), qui est gardée. Seulement vers une fiche que
 * requestClientMatchesAction propose ; même droit que la suppression, une
 * fiche disparaissant. Renvoie les rendez-vous qui ont changé de fiche.
 */
export async function attachRequestToClientAction(appointmentId: string, clientId: string): Promise<{ ok: true; appointments: Appointment[] } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Session expirée." };
  if (!hasPermission(user, "DELETE_CLIENTS")) return { ok: false, error: "Vous n'avez pas la permission de fusionner des fiches." };
  const matches = await requestClientMatchesAction(appointmentId);
  if (!matches.some((match) => match.id === clientId)) return { ok: false, error: "Cette fiche ne correspond plus à la demande." };
  const db = await currentDb();
  const appointment = await db.appointment.findUnique({ where: { id: appointmentId }, select: { clientId: true } });
  const removedId = appointment?.clientId;
  if (!removedId) return { ok: false, error: "Demande introuvable." };
  const moved = await db.appointment.findMany({ where: { clientId: removedId }, select: { id: true } });
  const merge = await mergeClients(db, clientId, removedId);
  if (!merge) return { ok: false, error: "Fiche introuvable." };
  await logAudit({ userId: user.id, action: "CLIENT_UPDATED", entityType: "Client", entityId: clientId, metadata: { merged: true, removedClientId: removedId, fromRequest: appointmentId } });
  await logAudit({ userId: user.id, action: "CLIENT_DELETED", entityType: "Client", entityId: removedId, metadata: { mergedInto: clientId } });
  const rows = await db.appointment.findMany({ where: { id: { in: moved.map((row) => row.id) } }, include: { animal: { select: { species: true } }, client: { select: { phone: true, email: true } }, slotOptions: { select: { id: true, date: true, start: true, rank: true } } } });
  revalidatePath("/dashboard/clients");
  return { ok: true, appointments: await withSectorVisits(db, rows.map(toAppointment)) };
}

/**
 * Date de la dernière séance de l'animal avant ce jour, pour la fiche du
 * rendez-vous au doigt. La date seule : ni compte rendu ni prestation.
 */
export async function lastSessionDateAction(animalId: string, before: string): Promise<string | null> {
  const user = await getCurrentUser();
  if (!user || typeof animalId !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(before)) return null;
  const db = await currentDb();
  const last = await db.consultation.findFirst({
    where: { animalId, status: "TERMINE", date: { lt: toDate(before) } },
    orderBy: { date: "desc" },
    select: { date: true },
  });
  return last ? last.date.toISOString().slice(0, 10) : null;
}
