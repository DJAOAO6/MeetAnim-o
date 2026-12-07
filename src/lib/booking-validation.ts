import { z } from "zod";
import { haversineDistanceKm } from "@/lib/geo";
import type { PublicService, PublicZone } from "@/data/public-booking";
import type { OpenIntervals } from "@/lib/availability";

/**
 * Logique pure de validation et de tarification de la réservation publique.
 * Volontairement séparée de src/lib/appointments-actions.ts ("use server") :
 * un fichier "use server" ne peut exporter que des fonctions async
 * (contrainte Next.js/React Server Functions), ce qui interdirait d'exporter
 * ces fonctions synchrones pures directement testables.
 */

const dateIdPattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export const publicBookingCoreSchema = z.object({
  serviceId: z.string().trim().min(1).max(200),
  date: z.string().regex(dateIdPattern, "Date invalide"),
  start: z.string().regex(timePattern, "Horaire invalide"),
  mode: z.enum(["cabinet", "home"]),
  location: z.string().trim().max(500).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
  clientName: z.string().trim().min(1).max(400),
  animalName: z.string().trim().min(1).max(200),
});

export type PublicBookingCore = z.infer<typeof publicBookingCoreSchema>;

/**
 * Une date de réservation n'est acceptable que si elle n'est pas déjà
 * passée et reste dans la fenêtre de réservation ouverte. Comparaison en
 * chaînes "YYYY-MM-DD" : l'ordre lexicographique correspond à l'ordre
 * chronologique pour ce format, pas besoin de reconstruire des objets Date.
 */
export function isBookingDateAcceptable(dateId: string, todayId: string, limitId: string): boolean {
  return dateId >= todayId && dateId <= limitId;
}

export function findServiceById(services: PublicService[], serviceId: string): PublicService | undefined {
  return services.find((service) => service.id === serviceId);
}

export function isModeAvailableForService(service: PublicService, mode: "cabinet" | "home"): boolean {
  return mode === "cabinet" ? service.cabinetEnabled : service.homeEnabled;
}

export function computeConsultationPrice(service: PublicService, mode: "cabinet" | "home"): number {
  return mode === "cabinet" ? service.cabinetPrice : service.homePrice;
}

function normalizeLocationText(value: string): string {
  return value.trim().toLocaleLowerCase("fr-FR").normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[’']/g, "'");
}

/**
 * Une adresse tombe-t-elle dans le secteur d'intervention d'une zone ?
 *
 * Exportée pour que l'écran public applique exactement la même règle que le
 * serveur : deux règles qui divergeraient donneraient une suggestion à
 * quelqu'un à qui elle serait ensuite refusée.
 */
export function isWithinZoneSector(zone: PublicZone, coordinates: { lat: number; lng: number } | null | undefined): boolean {
  if (!zone.sector || !coordinates) return false;
  return haversineDistanceKm(coordinates, { lat: zone.sector.lat, lng: zone.sector.lng }) <= zone.sector.radiusKm;
}

/**
 * Retrouve la zone correspondant à une adresse, indépendamment de ce que le
 * client prétend. Deux façons d'appartenir à une zone, et il suffit d'une :
 *
 * - la commune ou le code postal figure dans la liste de la zone ;
 * - l'adresse tombe dans son secteur d'intervention (lieu + rayon).
 *
 * Les coordonnées sont facultatives : sans elles, on retrouve exactement le
 * comportement d'avant les secteurs, et les appelants qui n'en ont pas (un
 * rendez-vous jamais géocodé, par exemple) continuent de fonctionner.
 */
export function findMatchingZone(
  zones: PublicZone[],
  postalCode: string | undefined,
  city: string | undefined,
  coordinates?: { lat: number; lng: number } | null,
): PublicZone | undefined {
  const normalizedCity = city ? normalizeLocationText(city) : "";
  const normalizedPostalCode = (postalCode ?? "").replace(/\s/g, "");
  const hasTextualClue = normalizedCity.length > 0 || normalizedPostalCode.length === 5;
  if (!hasTextualClue && !coordinates) return undefined;

  return zones.find((zone) =>
    (normalizedCity.length > 0 && zone.cities.some((cityName) => normalizeLocationText(cityName) === normalizedCity))
    || (normalizedPostalCode.length === 5 && zone.postalCodes.includes(normalizedPostalCode))
    || isWithinZoneSector(zone, coordinates),
  );
}

export function computeTravelFee(service: PublicService, mode: "cabinet" | "home", zones: PublicZone[], postalCode: string | undefined, city: string | undefined): number {
  if (mode !== "home") return 0;
  if (service.travelFeeMode === "fixed") return service.fixedTravelFee;
  if (service.travelFeeMode === "zone") {
    const zone = findMatchingZone(zones, postalCode, city);
    return zone ? service.zoneFees[zone.name] ?? 0 : 0;
  }
  return 0;
}

export function computeTotalPrice(service: PublicService, mode: "cabinet" | "home", zones: PublicZone[], postalCode: string | undefined, city: string | undefined): number {
  return computeConsultationPrice(service, mode) + computeTravelFee(service, mode, zones, postalCode, city);
}

/**
 * Conversions et comparaison d'intervalles horaires, partagées entre la
 * détection de conflit côté serveur (hasConflict) et le filtrage des
 * créneaux affichés côté client (schedule-step.tsx) : les deux doivent
 * appliquer exactement la même règle de recouvrement, pas juste l'égalité
 * stricte d'un horaire de départ.
 */
export function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function minutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Deux intervalles [startA, startA+durationA) et [startB, startB+durationB)
 * se recouvrent dès que l'un commence avant que l'autre ne se termine, dans
 * les deux sens — condition standard de recouvrement d'intervalles.
 */
export function intervalsOverlap(startA: number, durationA: number, startB: number, durationB: number): boolean {
  return startA < startB + durationB && startB < startA + durationA;
}

/** Les tampons qui s'ajoutent après un rendez-vous (réglages de disponibilités). */
export type AppointmentBuffers = { travelBuffer: number; breakAfterAppointment: number };

/** Les différentes écritures du mode selon la couche (base, page publique, agenda). */
export type BufferedMode = "CABINET" | "DOMICILE" | "HOME" | "cabinet" | "home";

/**
 * Combien de temps un rendez-vous occupe l'agenda — la seule fonction qui en
 * décide, partout (serveur, page publique, agenda, tournées) :
 * cabinet = durée + pause ; domicile = durée + trajet + pause.
 */
export function occupiedMinutes(appointment: { duration: number; mode: BufferedMode }, settings: AppointmentBuffers): number {
  const home = appointment.mode === "DOMICILE" || appointment.mode === "HOME" || appointment.mode === "home";
  return appointment.duration + (home ? settings.travelBuffer : 0) + (settings.breakAfterAppointment ?? 0);
}

/**
 * Un intervalle déjà occupé ce jour-là. `mode` présent : un rendez-vous, dont
 * les tampons comptent ; absent : un créneau bloqué ou une période occupée
 * d'un agenda externe, qui ne compte que pour sa durée.
 */
export type OccupiedInterval = { start: string; duration: number; mode?: BufferedMode };

/**
 * Le candidat entre-t-il en conflit avec un intervalle existant ? Face à un
 * rendez-vous, les tampons comptent dans les deux sens : le nouveau ne doit
 * pas empiéter sur le trajet ou la pause du précédent, ni ses propres
 * trajet et pause sur le suivant. Le tampon du dernier rendez-vous de la
 * journée peut dépasser la fermeture : seuls les horaires de la durée sont
 * vérifiés (fitsWithinOpenHours).
 */
export function conflictsWith(
  candidate: { start: number; duration: number; mode: BufferedMode },
  existing: { start: number; duration: number; mode?: BufferedMode },
  settings: AppointmentBuffers,
): boolean {
  if (!existing.mode) return intervalsOverlap(candidate.start, candidate.duration, existing.start, existing.duration);
  return intervalsOverlap(
    candidate.start, occupiedMinutes(candidate, settings),
    existing.start, occupiedMinutes({ duration: existing.duration, mode: existing.mode }, settings),
  );
}

/**
 * Visite multi-animaux (chantier C6) : les rendez-vous d'un même lot se
 * suivent sans tampon (une seule visite, une seule adresse). Entre eux, seul
 * un vrai chevauchement compte ; face aux autres, les règles de
 * conflictsWith. Le lot se comporte ainsi comme un seul bloc : le tampon
 * d'un rendez-vous du lot retombe dans le suivant, seul celui du dernier
 * dépasse.
 */
export function conflictsWithVisit(
  candidate: { start: number; duration: number; mode: BufferedMode; visitGroupId?: string | null },
  existing: { start: number; duration: number; mode?: BufferedMode; visitGroupId?: string | null },
  settings: AppointmentBuffers,
): boolean {
  if (candidate.visitGroupId && candidate.visitGroupId === existing.visitGroupId) {
    return intervalsOverlap(candidate.start, candidate.duration, existing.start, existing.duration);
  }
  return conflictsWith(candidate, existing, settings);
}

/** Heures de début des rendez-vous d'une visite, enchaînés à partir de `start` (minutes). */
export function chainVisitStarts(start: number, durations: number[]): number[] {
  const starts: number[] = [];
  let cursor = start;
  for (const duration of durations) {
    starts.push(cursor);
    cursor += duration;
  }
  return starts;
}

/** Le créneau candidat ne heurte aucun des intervalles occupés du jour. */
export function isSlotFree(candidate: { start: number; duration: number; mode: BufferedMode }, occupied: OccupiedInterval[], settings: AppointmentBuffers): boolean {
  return !occupied.some((item) => conflictsWith(candidate, { start: timeToMinutes(item.start), duration: item.duration, mode: item.mode }, settings));
}

/**
 * Piège anti-bot discret : un envoi plus rapide que le temps humain minimum
 * plausible pour remplir le tunnel est très probablement automatisé. Le
 * timestamp de départ vient du client (mount du tunnel) : ce n'est pas une
 * preuve cryptographique, seulement un signal supplémentaire à combiner avec
 * le rate limiting, pas une défense à lui seul.
 */
export const MIN_FORM_FILL_MS = 3000;

export function passesMinimumFillTime(startedAt: number | undefined, now: number): boolean {
  if (startedAt === undefined || !Number.isFinite(startedAt)) return false;
  return now - startedAt >= MIN_FORM_FILL_MS;
}

/**
 * Fuseau du praticien (seul aujourd'hui, cabinet en France) : sert
 * uniquement à déterminer "quel jour sommes-nous" pour l'ouverture de la
 * fenêtre de réservation, indépendamment du fuseau du serveur d'exécution
 * ou du navigateur du visiteur. Tout le reste (arithmétique de calendrier,
 * lecture de getDayAvailability) reste ensuite en accesseurs Date locaux
 * "au midi" — un intervalle sûr pour tout fuseau réel (aucun n'a un
 * décalage ≥ 12h), donc cohérent quel que soit l'environnement d'exécution.
 */
export const PRACTITIONER_TIME_ZONE = "Europe/Paris";

export function todayIdInTimeZone(timeZone: string, now: Date = new Date()): string {
  // Le calendrier "en-CA" formate nativement en YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * Reconstruit un objet Date "au midi local" à partir d'un identifiant
 * YYYY-MM-DD, pour ensuite l'utiliser avec des accesseurs locaux
 * (getDay/getDate/...) sans risque de bascule de jour lié au fuseau
 * d'exécution ou à un changement d'heure.
 */
export function parseDateIdToLocalNoon(dateId: string): Date {
  const [year, month, day] = dateId.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

export function toLocalDateId(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function capitalizeFrench(value: string): string {
  return value.charAt(0).toLocaleUpperCase("fr-FR") + value.slice(1);
}

const weekdayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long" });
const shortDateFormatter = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const fullDateFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/**
 * Formatage français d'un identifiant de date, indépendant de toute liste
 * générée à l'avance — utilisé aussi bien pour construire les créneaux
 * proposés (src/lib/public-schedule.ts) que pour ré-afficher une date déjà
 * choisie (résumé, écran de succès) sans dépendre d'une recherche dans une
 * liste qui pourrait ne plus la contenir.
 */
export function formatBookingDateLabels(dateId: string): { weekday: string; shortLabel: string; fullLabel: string } {
  const date = parseDateIdToLocalNoon(dateId);
  return {
    weekday: capitalizeFrench(weekdayFormatter.format(date)),
    shortLabel: shortDateFormatter.format(date),
    fullLabel: capitalizeFrench(fullDateFormatter.format(date)),
  };
}

/**
 * Un rendez-vous [startMinutes, startMinutes+durationMinutes) ne tient dans
 * les disponibilités (getDayAvailability) que s'il est entièrement contenu
 * dans un seul intervalle ouvert pour le mode demandé — à la minute près :
 * une plage qui finit à 12:30 n'accepte pas un rendez-vous de 12:00 à 13:00.
 */
export function fitsWithinOpenHours(intervals: OpenIntervals | null, mode: "cabinet" | "home", startMinutes: number, durationMinutes: number): boolean {
  if (!intervals || durationMinutes <= 0) return false;
  const endMinutes = startMinutes + durationMinutes;
  return intervals[mode].some(([start, end]) => startMinutes >= start && endMinutes <= end);
}

/**
 * Répartit des horaires de départ ("HH:MM") en Matin / Après-midi pour
 * l'affichage du calendrier (src/components/booking/schedule-step.tsx) :
 * bascule à midi, pas de groupe Soir distinct (les horaires du soir
 * restent dans Après-midi — demande explicite, la distinction n'apportait
 * rien pour ce cabinet). Un groupe vide est simplement un tableau vide — à
 * l'appelant de ne pas afficher son titre plutôt que de le laisser orphelin.
 */
export function groupSlotsByPeriod(slots: string[]): { morning: string[]; afternoon: string[] } {
  const morning: string[] = [];
  const afternoon: string[] = [];
  for (const slot of slots) {
    if (timeToMinutes(slot) < 12 * 60) morning.push(slot);
    else afternoon.push(slot);
  }
  return { morning, afternoon };
}

/**
 * Décale un identifiant de mois "YYYY-MM" de `delta` mois (positif ou
 * négatif), en passant par un objet Date pour que le report d'année soit
 * géré par le moteur JS plutôt que recalculé à la main.
 */
export function addMonths(monthId: string, delta: number): string {
  const [year, month] = monthId.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1, 12);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Liste tous les identifiants de date ("YYYY-MM-DD") d'un mois calendaire
 * complet, avec le nombre de cellules vides à laisser avant le 1er pour
 * aligner les jours sur la bonne colonne d'une grille semaine-lundi-first
 * (LUN MAR MER JEU VEN SAM DIM). Le calendrier a besoin de tous les jours du
 * mois, pas seulement de ceux qui ont des créneaux — voir
 * PROMPT-CALENDRIER.md §A2.
 */
export function getMonthGridDays(monthId: string): { leadingBlanks: number; dateIds: string[] } {
  const [year, month] = monthId.split("-").map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const dateIds = Array.from({ length: daysInMonth }, (_, index) => {
    const day = index + 1;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  });
  return { leadingBlanks: firstWeekday, dateIds };
}

export const SLOT_GRANULARITY_MINUTES = 30;

/**
 * Fenêtre glissante de réservation : le lendemain (aucune réservation le
 * jour même) jusqu'à 90 jours plus tard — voir src/lib/public-schedule.ts.
 * Définie ici plutôt que dans ce fichier "use server" : un fichier "use
 * server" ne peut exporter que des fonctions async, pas une constante.
 */
export const BOOKING_WINDOW_DAYS = 90;

/**
 * Génère les horaires de départ candidats qui tiennent entièrement dans un
 * intervalle ouvert pour le mode et la durée demandés.
 *
 * Avec un pas (réglé par le praticien dans Paramètres > Disponibilités, sinon
 * SLOT_GRANULARITY_MINUTES) : le début de chaque intervalle ouvert, puis les
 * heures rondes de ce pas (9:00, 9:30…) — une plage qui commence à 9:20, ou
 * qui reprend après une fermeture à 14:45, propose donc aussi ce premier
 * horaire. Un pas à 0 (« À la suite ») enchaîne les créneaux sur la durée de
 * la prestation plus la pause, à partir du début de chaque intervalle.
 */
export function generateCandidateStarts(intervals: OpenIntervals | null, mode: "cabinet" | "home", durationMinutes: number, slotIntervalMinutes: number = SLOT_GRANULARITY_MINUTES, breakAfterMinutes = 0): string[] {
  if (!intervals || durationMinutes <= 0) return [];
  const starts = new Set<number>();
  for (const [start, end] of intervals[mode]) {
    if (slotIntervalMinutes > 0) {
      if (start + durationMinutes <= end) starts.add(start);
      for (let minutes = Math.ceil(start / slotIntervalMinutes) * slotIntervalMinutes; minutes + durationMinutes <= end; minutes += slotIntervalMinutes) starts.add(minutes);
    } else {
      for (let minutes = start; minutes + durationMinutes <= end; minutes += durationMinutes + breakAfterMinutes) starts.add(minutes);
    }
  }
  return [...starts].sort((first, second) => first - second).map(minutesToTime);
}

/**
 * Référence courte et lisible dérivée de l'identifiant réel (cuid, pas
 * pensé pour être lu/dicté) — purement cosmétique, l'identifiant complet
 * reste la clé stockée en base. Partagée entre l'email de confirmation
 * (appointments-actions.ts) et l'écran de succès (summary-steps.tsx) pour
 * qu'un client puisse relier les deux.
 */
export function formatBookingReference(id: string): string {
  return id.slice(-8).toUpperCase();
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Échappe une valeur texte pour un champ .ics (RFC 5545 §3.3.11) :
 * antislash, virgule, point-virgule et retour à la ligne sont des
 * caractères spéciaux du format qui casseraient le fichier s'ils
 * apparaissaient tels quels (ex. une adresse contenant une virgule).
 */
function escapeIcsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\n/g, "\\n");
}

export type IcsEventInput = {
  uid: string;
  dateId: string;
  start: string;
  durationMinutes: number;
  summary: string;
  description: string;
  location: string;
};

function formatIcsFloating(date: Date): string {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}T${pad2(date.getHours())}${pad2(date.getMinutes())}00`;
}

function formatIcsUtc(date: Date): string {
  return `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`;
}

/**
 * Lignes d'un seul VEVENT (sans l'enveloppe VCALENDAR) — factorisé pour être
 * réutilisé aussi bien par buildIcsContent (un seul événement, bouton
 * "Ajouter à mon calendrier") que par buildIcsCalendar (plusieurs
 * événements, abonnement ICS du professionnel — src/app/api/calendar/feed).
 * DTSTART/DTEND en heure "flottante" (sans suffixe Z ni TZID) plutôt qu'en
 * UTC précis : convertir correctement Europe/Paris vers UTC exige de gérer
 * les changements d'heure été/hiver, hors de portée pour ce gain ponctuel —
 * une heure flottante est interprétée par la plupart des calendriers dans le
 * fuseau local du lecteur, ce qui coïncide avec celui du praticien pour
 * l'immense majorité de ses clients (patientèle locale). DTSTAMP
 * (horodatage de génération, sémantiquement différent de DTSTART) reste en
 * UTC réel comme l'exige RFC 5545.
 */
function buildIcsEventLines(input: IcsEventInput, now: Date): string[] {
  const [year, month, day] = input.dateId.split("-").map(Number);
  const [startHour, startMinute] = input.start.split(":").map(Number);
  const startDate = new Date(year, month - 1, day, startHour, startMinute);
  const endDate = new Date(startDate.getTime() + input.durationMinutes * 60_000);

  return [
    "BEGIN:VEVENT",
    `UID:${input.uid}`,
    `DTSTAMP:${formatIcsUtc(now)}`,
    `DTSTART:${formatIcsFloating(startDate)}`,
    `DTEND:${formatIcsFloating(endDate)}`,
    `SUMMARY:${escapeIcsText(input.summary)}`,
    `DESCRIPTION:${escapeIcsText(input.description)}`,
    `LOCATION:${escapeIcsText(input.location)}`,
    "END:VEVENT",
  ];
}

/** Construit un fichier .ics minimal (un seul VEVENT) pour le bouton "Ajouter à mon calendrier" de l'écran de succès (BookingSuccess). */
export function buildIcsContent(input: IcsEventInput, now: Date = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//1002 Pattes//Reservation publique//FR",
    "CALSCALE:GREGORIAN",
    ...buildIcsEventLines(input, now),
    "END:VCALENDAR",
  ];
  // RFC 5545 impose des fins de ligne CRLF.
  return lines.join("\r\n");
}

/**
 * Calendrier .ics complet (plusieurs VEVENT) — abonnement privé du
 * professionnel (étape 18 du chantier calendrier). METHOD:PUBLISH et
 * X-WR-CALNAME/X-PUBLISHED-TTL sont des extensions largement supportées
 * (Apple Calendar, Google, Outlook) pour un flux abonné plutôt qu'un import
 * ponctuel.
 */
export function buildIcsCalendar(events: IcsEventInput[], calendarName: string, now: Date = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//1002 Pattes//Agenda professionnel//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    "X-PUBLISHED-TTL:PT1H",
    ...events.flatMap((event) => buildIcsEventLines(event, now)),
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

/**
 * Un numéro de téléphone joignable (audit du 2026-12-07, A7 : « 123456 »
 * passait) : dix chiffres commençant par 0, ou un numéro international
 * (+ et 8 à 15 chiffres). Espaces, points, tirets et parenthèses tolérés.
 */
export function isPlausiblePhone(value: string): boolean {
  const trimmed = value.trim();
  if (!/^[0-9+()\s.-]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) return digits.length >= 8 && digits.length <= 15;
  return /^0\d{9}$/.test(digits);
}
