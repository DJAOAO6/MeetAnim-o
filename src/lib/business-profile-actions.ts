"use server";

import { cleanPaymentMethods } from "@/lib/payment-methods";
import { cleanServiceArea, serviceAreaText } from "@/lib/service-area";
import { SLUG_QUARANTINE_ERROR, registrationNumberTaken, slugInQuarantine } from "@/lib/organization-access";
import { REGISTRATION_NUMBER_TAKEN_ERROR, professionChangeProblem, registrationNumberProblem } from "@/lib/registration-number";
import { revalidatePath } from "next/cache";
import type { ScopedPrismaClient } from "@/lib/db";
import { currentDb, currentOrganization, moduleOpenFor, readDb } from "@/lib/organization";
import { logSettingsChange } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import { getDayAvailability } from "@/lib/availability";
import { openingProblem } from "@/lib/availability-editing";
import { fitsWithinOpenHours, parseDateIdToLocalNoon, timeToMinutes } from "@/lib/booking-validation";
import { geocodeAddress } from "@/lib/geocoding";
import { sanitizeReminderRules } from "@/lib/appointment-reminders";
import { sanitizeFollowUpRules } from "@/lib/follow-up-rules";
import { initialSettings, type AvailabilitySettings, type ProfileSettings, type ReminderSettings } from "@/data/settings";
import type { Prisma } from "@/generated/prisma/client";
import { blankProfile } from "@/lib/blank-profile";
import { slugProblem } from "@/lib/slug";
import { imageProblem } from "@/lib/images/validate-image";
import { PUBLIC_LINK_LABELS, safeHttpUrl, type PublicLinkField } from "@/lib/public-links";

export type BusinessProfileData = ProfileSettings & {
  publicColor: string;
  cabinetAvailable: boolean;
  homeAvailable: boolean;
  latitude: number | null;
  longitude: number | null;
  // Coordonnées du point de départ privé : calculées ici à partir de
  // l'adresse saisie, jamais renseignées par le formulaire.
  departureLatitude: number | null;
  departureLongitude: number | null;
};


/** Adresse complète transmise au géocodeur IGN, dans un format qu'il résout de façon fiable. */
function fullAddress(profile: Pick<ProfileSettings, "address" | "postalCode" | "city">): string {
  return `${profile.address} ${profile.postalCode} ${profile.city}`;
}

/**
 * Le profil d'un cabinet donné. Les chemins sans session — tâches de fond,
 * envoi d'e-mails après la réponse — passent ici celui qu'ils traitent,
 * pour ne jamais signer un message du nom d'un autre professionnel.
 */
export async function businessProfileOf(db: ScopedPrismaClient): Promise<BusinessProfileData> {
  const row = await db.businessProfile.findFirst();
  return row ?? await db.businessProfile.create({ data: blankProfile() });
}

export async function getBusinessProfile(scoped?: ScopedPrismaClient): Promise<BusinessProfileData> {
  // Lu des deux côtés : par l'espace professionnel et par la page de
  // réservation, qui désigne son cabinet par le lien suivi.
  const db = scoped ?? await readDb();
  const row = await db.businessProfile.findFirst();
  if (row) return row;
  const created = await db.businessProfile.create({ data: blankProfile() });
  return created;
}

export type BusinessProfileActionResult = { ok: true; warning?: string } | { ok: false; error: string };

const DEPARTURE_GEOCODING_FAILED_WARNING = "Le point de départ n’a pas pu être localisé. Les itinéraires de tournée partiront du premier arrêt.";

const GEOCODING_FAILED_WARNING = "L’adresse du cabinet n’a pas pu être localisée. Les itinéraires de tournée partiront du premier arrêt.";

/** Ce que le formulaire de profil a le droit d'écrire. */
const PROFILE_FIELDS = [
  "firstName", "lastName", "profession", "company", "phone", "email", "address", "postalCode", "city", "location", "bio",
  "photo", "logo", "publicColor", "tagline", "coverPicture", "website", "facebook", "instagram", "linkedin", "registrationNumber",
  "paymentMethods", "acceptedPayments", "cabinetName", "cabinetInstructions", "parkingInformation", "accessibilityInformation",
  "showPhonePublicly", "showAddressPublicly", "showHoursPublicly", "showSocialsPublicly", "showPaymentsPublicly",
  "practiceMode", "departureLabel", "departureAddress",
] as const satisfies readonly (keyof BusinessProfileData)[];

export async function updateBusinessProfileAction(input: BusinessProfileData): Promise<BusinessProfileActionResult> {
  const user = await requireUser();
  const db = await currentDb();
  if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) {
    return { ok: false, error: "Vous n'avez pas la permission de modifier les paramètres publics." };
  }

  const slug = input.slug.trim();
  if (!slug) return { ok: false, error: "Le lien public ne peut pas être vide." };

  const existing = await db.businessProfile.findFirst();
  // Photo, logo et couverture contrôlés côté serveur (SEC-22), sauf ceux
  // déjà enregistrés tels quels.
  for (const field of ["photo", "logo", "coverPicture"] as const) {
    if (input[field] === existing?.[field]) continue;
    const problem = imageProblem(input[field], { maxChars: 800_000, allowInitials: true });
    if (problem) return { ok: false, error: problem };
  }
  if (!existing || existing.slug !== slug) {
    const problem = slugProblem(slug);
    if (problem) return { ok: false, error: problem };
    if (await slugInQuarantine(slug)) return { ok: false, error: SLUG_QUARANTINE_ERROR };
  }

  // Métier (C4) : figé une fois l'espace configuré. Numéro RNA : exigé d'un
  // ostéopathe tant que l'espace n'est pas vérifié, propre à un seul espace,
  // et figé une fois vérifié.
  const organization = await currentOrganization();
  const professionProblem = professionChangeProblem({ onboarded: Boolean(organization.onboardedAt), current: existing?.profession, next: input.profession });
  if (professionProblem) return { ok: false, error: professionProblem };
  const registrationNumber = input.registrationNumber?.trim() || null;
  const registrationProblem = registrationNumberProblem({ profession: input.profession, next: registrationNumber, current: existing?.registrationNumber, status: organization.verificationStatus });
  if (registrationProblem) return { ok: false, error: registrationProblem };
  if (await registrationNumberTaken(registrationNumber, organization.id)) return { ok: false, error: REGISTRATION_NUMBER_TAKEN_ERROR };

  // Seuls les champs du formulaire de profil sont écrits, nommément. Le
  // formulaire reçoit la ligne entière (horaires, rappels, brouillon de la
  // page publique…) telle qu'elle était à l'ouverture de la page : la
  // réécrire effacerait ce qui a changé depuis, ailleurs.
  // cabinetAvailable/homeAvailable restent gérés par
  // updateManualAvailabilityAction (badges du tableau de bord) ;
  // latitude/longitude sont recalculées ci-dessous à partir de l'adresse.
  const { cabinetAvailable, homeAvailable } = input;
  const profileFields = Object.fromEntries(PROFILE_FIELDS.map((key) => [key, input[key]])) as Pick<BusinessProfileData, (typeof PROFILE_FIELDS)[number]>;
  const data: Prisma.BusinessProfileUpdateInput = { ...profileFields, slug, registrationNumber, paymentMethods: cleanPaymentMethods(input.paymentMethods) };
  // Avec l'éditeur de page, l'œil des sections Adresse et Horaires décide
  // seul (publication, public-page-actions.ts) : un formulaire ouvert avant
  // la publication ne le rétablit pas.
  if (await moduleOpenFor(db, "PUBLIC_PAGE")) {
    delete data.showAddressPublicly;
    delete data.showHoursPublicly;
  }

  // Site et réseaux deviennent des liens sur la page de réservation : seules
  // les adresses web passent, complétées de https:// au besoin.
  for (const field of Object.keys(PUBLIC_LINK_LABELS) as PublicLinkField[]) {
    const raw = input[field]?.trim();
    if (!raw) { data[field] = null; continue; }
    const url = safeHttpUrl(raw);
    if (!url) return { ok: false, error: `${PUBLIC_LINK_LABELS[field]} : « ${raw.slice(0, 60)} » n’est pas une adresse web. Collez le lien complet, par exemple https://${field === "website" ? "monsite.fr" : `${field}.com/votre-page`}.` };
    data[field] = url;
  }

  // Secteur d'intervention : contrôlé ici, et le texte public en est généré.
  // Sans secteur choisi, le texte libre existant reste tel quel.
  const area = cleanServiceArea(input);
  data.serviceAreaLabel = area?.label ?? null;
  data.serviceAreaLatitude = area?.latitude ?? null;
  data.serviceAreaLongitude = area?.longitude ?? null;
  data.serviceAreaRadiusKm = area?.radiusKm ?? null;
  if (area) data.location = serviceAreaText(area);

  // Ne re-géocoder que si l'adresse a réellement changé : ni gaspiller un
  // appel externe à chaque enregistrement, ni écraser de bonnes coordonnées
  // par une panne passagère de l'IGN sur un champ qui n'a pas bougé.
  const addressChanged = !existing || existing.address !== profileFields.address || existing.postalCode !== profileFields.postalCode || existing.city !== profileFields.city;
  let warning: string | undefined;

  if (addressChanged) {
    const geocoded = await geocodeAddress(fullAddress(profileFields));
    if (geocoded) {
      data.latitude = geocoded.latitude;
      data.longitude = geocoded.longitude;
    } else {
      // Les anciennes coordonnées pointaient vers l'ancienne adresse : les
      // garder serait pire que de les vider, puisqu'elles deviendraient
      // silencieusement fausses plutôt qu'absentes.
      data.latitude = null;
      data.longitude = null;
      warning = GEOCODING_FAILED_WARNING;
    }
  }

  // Point de départ privé : même prudence que pour l'adresse du cabinet —
  // re-géocodé seulement s'il a changé, et vidé plutôt que laissé faux si
  // l'adresse n'est plus localisable.
  const departure = profileFields.departureAddress?.trim() || null;
  data.departureAddress = departure;
  if (!existing || (existing.departureAddress ?? null) !== departure) {
    const geocoded = departure ? await geocodeAddress(departure) : null;
    data.departureLatitude = geocoded?.latitude ?? null;
    data.departureLongitude = geocoded?.longitude ?? null;
    if (departure && !geocoded) warning = DEPARTURE_GEOCODING_FAILED_WARNING;
  }

  try {
    if (existing) {
      await db.businessProfile.update({ where: { id: existing.id }, data });
    } else {
      await db.businessProfile.create({ data: { ...data, cabinetAvailable, homeAvailable } as Prisma.BusinessProfileCreateInput });
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      // Deux index uniques : le lien, et le numéro RNA (doublon apparu entre
      // la vérification ci-dessus et l'écriture).
      if (JSON.stringify(error).includes("registrationNumber")) return { ok: false, error: REGISTRATION_NUMBER_TAKEN_ERROR };
      return { ok: false, error: "Ce lien public est déjà utilisé." };
    }
    throw error;
  }

  revalidatePath(`/reserver/${slug}`);
  if (existing && existing.slug !== slug) revalidatePath(`/reserver/${existing.slug}`);
  revalidatePath("/dashboard/parametres");

  await logSettingsChange("profile");
  return { ok: true, warning };
}

/**
 * Rattrapage : géocode l'adresse du cabinet déjà enregistrée, sans attendre
 * qu'elle soit modifiée. Utile juste après le déploiement de ce champ, pour
 * un profil créé avant son existence. `npm run geocode:profile`.
 */
export async function geocodeBusinessProfileAction(): Promise<BusinessProfileActionResult> {
  const user = await requireUser();
  const db = await currentDb();
  if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) {
    return { ok: false, error: "Vous n'avez pas la permission de modifier les paramètres publics." };
  }

  const existing = await db.businessProfile.findFirst();
  if (!existing) return { ok: false, error: "Aucun profil à géocoder." };

  const geocoded = await geocodeAddress(fullAddress(existing));
  if (!geocoded) return { ok: false, error: GEOCODING_FAILED_WARNING };

  await db.businessProfile.update({ where: { id: existing.id }, data: { latitude: geocoded.latitude, longitude: geocoded.longitude } });
  revalidatePath("/dashboard/parametres");
  return { ok: true };
}

/**
 * Fermeture/réouverture manuelle Cabinet/Domicile, déclenchée depuis les
 * badges du tableau de bord. Persistée en base (cabinetAvailable/
 * homeAvailable, déjà lues côté serveur par /reserver/[slug] et
 * submitPublicBookingAction) plutôt qu'en localStorage — un réglage qui ne
 * survivait qu'au navigateur de la praticienne n'avait aucun effet réel sur
 * la réservation publique (AUDIT-PRODUIT-2026-08-30.md, finding P0 en tête).
 */
export async function updateManualAvailabilityAction(cabinetAvailable: boolean, homeAvailable: boolean): Promise<BusinessProfileActionResult> {
  const user = await requireUser();
  const db = await currentDb();
  if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) {
    return { ok: false, error: "Vous n'avez pas la permission de modifier les disponibilités." };
  }

  const existing = await db.businessProfile.findFirst({ select: { id: true, slug: true } });
  if (existing) {
    await db.businessProfile.update({ where: { id: existing.id }, data: { cabinetAvailable, homeAvailable } });
    revalidatePath(`/reserver/${existing.slug}`);
  } else {
    const created = await db.businessProfile.create({ data: { ...blankProfile(), cabinetAvailable, homeAvailable } });
    revalidatePath(`/reserver/${created.slug}`);
  }

  revalidatePath("/dashboard");
  await logSettingsChange("manual-availability");
  return { ok: true };
}

export async function getAvailability(scoped?: ScopedPrismaClient): Promise<AvailabilitySettings> {
  // Un cabinet précis quand l'appelant le connaît (page publique, résolue par
  // son lien) ; sinon l'accès partagé.
  const db = scoped ?? await readDb();
  const row = await db.businessProfile.findFirst({ select: { availability: true } });
  if (!row?.availability) return initialSettings.availability;
  // Colonne Json : un profil enregistré avant l'ajout de
  // defaultAppointmentDuration/slotInterval ne les a pas encore en base —
  // à distinguer d'un slotInterval valant explicitement 0 ("Désactivé").
  const stored = row.availability as unknown as AvailabilitySettings;
  const defaults = initialSettings.availability;
  return {
    ...stored,
    // Un enregistrement partiel (sans jours, sans fermetures…) ne doit
    // jamais faire tomber la page publique ni le tableau de bord, qui
    // parcourent ces listes sans précaution : on complète par les valeurs
    // d'un profil neuf.
    days: Array.isArray(stored.days) ? stored.days : defaults.days,
    closures: stored.closures ?? [],
    vacations: stored.vacations ?? [],
    travelBuffer: stored.travelBuffer ?? defaults.travelBuffer,
    defaultAppointmentDuration: stored.defaultAppointmentDuration || initialSettings.availability.defaultAppointmentDuration,
    slotInterval: stored.slotInterval ?? initialSettings.availability.slotInterval,
    breakAfterAppointment: stored.breakAfterAppointment ?? 0,
    openings: stored.openings ?? [],
    allowMultipleSlotRequests: stored.allowMultipleSlotRequests ?? false,
  };
}

export type AvailabilityConflict = { appointmentId: string; date: string; start: string; clientName: string; animalName: string };
export type UpdateAvailabilityResult = { ok: true } | { ok: false; error: string; conflicts?: AvailabilityConflict[] };

/**
 * Rendez-vous confirmés/en attente à venir qui ne tiendraient plus dans la
 * nouvelle configuration de disponibilités (AUDIT_COMPLET.md P2-19) —
 * même règle que la page publique (fitsWithinOpenHours, à la minute).
 */
async function findAvailabilityConflicts(newAvailability: AvailabilitySettings): Promise<AvailabilityConflict[]> {
  const db = await currentDb();
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const upcoming = await db.appointment.findMany({
    where: { status: { in: ["CONFIRMED", "PENDING"] }, date: { gte: today } },
    select: { id: true, date: true, start: true, duration: true, mode: true, clientName: true, animalName: true },
  });

  const conflicts: AvailabilityConflict[] = [];
  for (const appointment of upcoming) {
    // appointment.date peut porter un horodatage non normalisé à minuit (bug
    // de qualité de données préexistant côté seed) — reconstruire une date
    // ancrée à midi heure locale à partir du jour calendaire UTC, pour que
    // .getDay() (utilisé par getDayAvailability) reflète toujours le bon
    // jour de la semaine, indépendamment du fuseau du serveur.
    const dateId = appointment.date.toISOString().slice(0, 10);
    const { intervals } = getDayAvailability(parseDateIdToLocalNoon(dateId), newAvailability);
    const mode = appointment.mode === "CABINET" ? "cabinet" : "home";
    const startMinutes = timeToMinutes(appointment.start);
    if (!fitsWithinOpenHours(intervals, mode, startMinutes, appointment.duration)) {
      conflicts.push({
        appointmentId: appointment.id,
        date: dateId,
        start: appointment.start,
        clientName: appointment.clientName,
        animalName: appointment.animalName,
      });
    }
  }
  return conflicts;
}

export async function updateAvailabilityAction(input: AvailabilitySettings, force = false): Promise<UpdateAvailabilityResult> {
  const user = await requireUser();
  const db = await currentDb();
  if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) {
    return { ok: false, error: "Vous n'avez pas la permission de modifier les disponibilités." };
  }
  const breakAfter = input.breakAfterAppointment ?? 0;
  if (!Number.isInteger(breakAfter) || breakAfter < 0 || breakAfter > 60) {
    return { ok: false, error: "Le temps de pause après un rendez-vous doit être compris entre 0 et 60 minutes." };
  }
  const minutesProblem = ([
    [input.defaultAppointmentDuration, 5, 480, "La durée d'une séance doit être comprise entre 5 minutes et 8 heures."],
    [input.travelBuffer ?? 0, 0, 240, "Le temps de trajet doit être compris entre 0 et 240 minutes."],
    [input.slotInterval ?? 0, 0, 240, "L'écart entre deux heures de début doit être compris entre 0 et 240 minutes."],
  ] as const).find(([value, min, max]) => !Number.isInteger(value) || value < min || value > max);
  if (minutesProblem) return { ok: false, error: minutesProblem[3] };
  input = { ...input, breakAfterAppointment: breakAfter, openings: input.openings ?? [] };
  const practice = await db.businessProfile.findFirst({ select: { practiceMode: true } });
  const openingError = input.openings.map((opening) => openingProblem(opening, practice?.practiceMode ?? "BOTH")).find(Boolean);
  if (openingError) return { ok: false, error: openingError };

  if (!force) {
    const conflicts = await findAvailabilityConflicts(input);
    if (conflicts.length > 0) {
      return {
        ok: false,
        error: `${conflicts.length} rendez-vous confirmé${conflicts.length > 1 ? "s" : ""} ne serai${conflicts.length > 1 ? "ent" : "t"} plus dans une plage disponible avec ces horaires.`,
        conflicts,
      };
    }
  }

  const existing = await db.businessProfile.findFirst({ select: { id: true } });
  if (existing) {
    await db.businessProfile.update({ where: { id: existing.id }, data: { availability: input as unknown as Prisma.InputJsonValue } });
  } else {
    await db.businessProfile.create({ data: { ...blankProfile(), availability: input as unknown as Prisma.InputJsonValue } });
  }

  revalidatePath("/dashboard/agenda");
  revalidatePath("/dashboard/parametres");
  revalidatePath("/dashboard");

  await logSettingsChange("availability");
  return { ok: true };
}

/**
 * Avant ce chantier, l'onglet Paramètres > Rappels n'écrivait que dans une
 * variable de module côté client (`sessionSettings`) : tout était perdu au
 * rechargement, malgré le toast "Modifications enregistrées"
 * (AUDIT-PRODUIT-2026-08-30.md, finding P0 §2). Même pattern Json que
 * getAvailability/updateAvailabilityAction ci-dessus.
 */
export async function getReminderSettings(): Promise<ReminderSettings> {
  return reminderSettingsOf(await readDb());
}

/**
 * Les réglages de rappel d'un cabinet donné. Les tâches de fond n'ont pas de
 * session : elles parcourent les cabinets et passent ici celui qu'elles
 * traitent.
 */
export async function reminderSettingsOf(db: ScopedPrismaClient): Promise<ReminderSettings> {
  const row = await db.businessProfile.findFirst({ select: { reminderSettings: true } });
  if (!row?.reminderSettings) return initialSettings.reminders;
  // Réglages enregistrés avant l'arrivée d'une clé : ils prennent sa valeur par défaut.
  return { ...initialSettings.reminders, ...(row.reminderSettings as unknown as Partial<ReminderSettings>) };
}

export async function updateReminderSettingsAction(input: ReminderSettings): Promise<BusinessProfileActionResult> {
  const user = await requireUser();
  const db = await currentDb();
  if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) {
    return { ok: false, error: "Vous n'avez pas la permission de modifier les réglages de rappels." };
  }

  // La mise en service de la réalisation automatique ne vient pas du
  // formulaire : gardée telle quelle, ou remise à maintenant quand on la
  // réactive (ce qui s'est terminé pendant qu'elle était coupée n'est pas
  // rattrapé d'un coup).
  const previous = await reminderSettingsOf(db);
  // Récap du soir : heure bornée côté serveur, quelle que soit la valeur reçue.
  const digestHour = Math.round(Number(input.dailyDigestHour));
  input = { ...input, dailyDigestEnabled: input.dailyDigestEnabled !== false, dailyDigestHour: Number.isFinite(digestHour) ? Math.min(22, Math.max(17, digestHour)) : 19 };
  // Rappels multiples : relus ici (délais permis, destinataire, longueur du mot).
  if (input.appointmentReminderRules !== undefined) {
    const rules = sanitizeReminderRules(input.appointmentReminderRules);
    input = { ...input, appointmentReminderRules: rules, appointmentReminderEnabled: rules.some((rule) => rule.recipient === "client") };
  }
  // Relances après séance : relues ici ; la première garde aussi les anciens
  // champs (modèle de l'envoi à la main depuis Relances).
  if (input.followUpRules !== undefined) {
    const rules = sanitizeFollowUpRules(input.followUpRules);
    const first = rules[0];
    const legacyDelay = first && first.unit === "mois" && [3, 6, 12].includes(first.amount) ? (`${first.amount} mois` as ReminderSettings["defaultDelay"]) : first ? input.defaultDelay : "Aucun";
    input = { ...input, followUpRules: rules, defaultDelay: legacyDelay, messageTemplate: first?.message.trim() ? first.message : input.messageTemplate };
  }
  // La date de mise en service de l'envoi automatique n'est jamais réécrite par le formulaire.
  input = { ...input, followUpAutoSend: input.followUpAutoSend !== false, followUpAutoSince: previous.followUpAutoSince ?? null };
  const reactivated = input.autoCompleteAppointments && !previous.autoCompleteAppointments;
  input = { ...input, autoCompleteSince: reactivated ? new Date().toISOString() : previous.autoCompleteSince ?? null };

  const existing = await db.businessProfile.findFirst({ select: { id: true } });
  if (existing) {
    await db.businessProfile.update({ where: { id: existing.id }, data: { reminderSettings: input as unknown as Prisma.InputJsonValue } });
  } else {
    await db.businessProfile.create({ data: { ...blankProfile(), reminderSettings: input as unknown as Prisma.InputJsonValue } });
  }

  revalidatePath("/dashboard/rappels");
  revalidatePath("/dashboard/parametres");

  await logSettingsChange("reminders");
  return { ok: true };
}

export type PeriodAppointment = { id: string; date: string; start: string; clientName: string; animalName: string; mode: "cabinet" | "home" };

/**
 * Rendez-vous déjà prévus sur une période, pour avertir avant de fermer.
 *
 * Fermer ne les annule jamais : la fermeture ne concerne que les nouvelles
 * réservations. L'avertissement existe pour que le praticien sache qu'il a
 * des personnes à prévenir, pas pour l'empêcher de fermer.
 */
export async function getAppointmentsInPeriodAction(startDateId: string, endDateId: string, scope: "cabinet" | "home" | "both"): Promise<PeriodAppointment[]> {
  await requireUser();
  const db = await currentDb();
  if (!startDateId || !endDateId || endDateId < startDateId) return [];

  const rows = await db.appointment.findMany({
    where: {
      status: { in: ["CONFIRMED", "PENDING"] },
      date: { gte: new Date(`${startDateId}T00:00:00.000Z`), lte: new Date(`${endDateId}T23:59:59.999Z`) },
      ...(scope === "both" ? {} : { mode: scope === "cabinet" ? "CABINET" : "DOMICILE" }),
    },
    select: { id: true, date: true, start: true, clientName: true, animalName: true, mode: true },
    orderBy: [{ date: "asc" }, { start: "asc" }],
    take: 50,
  });

  return rows.map((row) => ({
    id: row.id,
    date: row.date.toISOString().slice(0, 10),
    start: row.start,
    clientName: row.clientName,
    animalName: row.animalName,
    mode: row.mode === "CABINET" ? "cabinet" : "home",
  }));
}
