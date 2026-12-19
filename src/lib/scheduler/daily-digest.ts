import "server-only";
import type { ScopedPrismaClient } from "@/lib/db";
import { businessProfileOf, reminderSettingsOf } from "@/lib/business-profile-actions";
import { getEmailProvider } from "@/lib/email/provider";
import { dailyDigestProfessionalTemplate, type DailyDigestVisit } from "@/lib/email/templates";
import { formatBookingDateLabels } from "@/lib/booking-validation";
import { composeCabinetAddress } from "@/lib/cabinet-address";
import { parisDateId, parisWallTimeToDate } from "@/lib/paris-time";
import { groupByVisit } from "@/lib/visit-group";

export type DailyDigestResult = "sent" | "nothing" | "not-yet" | "disabled" | "no-recipient" | "already" | "failed";

const KIND = "DAILY_DIGEST";
const STALE_CLAIM_MS = 60 * 60 * 1000;

function endOf(start: string, duration: number): string {
  const total = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5)) + duration;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Réserve l'envoi du jour ; faux s'il est déjà parti ou en cours ailleurs. */
async function claim(db: ScopedPrismaClient, key: string, now: Date): Promise<boolean> {
  try {
    await db.sentNotification.create({ data: { kind: KIND, key, claimedAt: now } });
    return true;
  } catch {
    // Déjà réservé : repris seulement si la réservation a été abandonnée
    // (serveur arrêté entre la réservation et l'envoi).
    const { count } = await db.sentNotification.updateMany({
      where: { kind: KIND, key, sentAt: null, claimedAt: { lt: new Date(now.getTime() - STALE_CLAIM_MS) } },
      data: { claimedAt: now },
    });
    return count > 0;
  }
}

/**
 * Récap du lendemain au professionnel (2026-12, demande de Loïc pour
 * Pauline) : chaque soir à l'heure choisie (19 h par défaut), s'il a des
 * séances confirmées le lendemain, il reçoit leur liste dans l'ordre, avec le
 * lieu de chacune. Rien n'est envoyé un soir sans séance le lendemain.
 *
 * Appelée chaque heure par le planificateur ; une fois par jour au plus,
 * grâce à la réservation en base (SentNotification). Un rendez-vous confirmé
 * après l'envoi n'en déclenche pas un second.
 */
export async function sendDailyDigest(db: ScopedPrismaClient, now: Date = new Date()): Promise<DailyDigestResult> {
  const settings = await reminderSettingsOf(db);
  if (!settings.dailyDigestEnabled) return "disabled";

  const today = parisDateId(now);
  const hour = Math.min(22, Math.max(17, Math.round(settings.dailyDigestHour || 19)));
  if (now.getTime() < parisWallTimeToDate(today, `${String(hour).padStart(2, "0")}:00`).getTime()) return "not-yet";

  const tomorrow = parisDateId(now, 1);
  const day = new Date(`${tomorrow}T00:00:00.000Z`);
  const appointments = await db.appointment.findMany({
    where: { date: day, status: { in: ["CONFIRMED", "PENDING"] } },
    select: {
      id: true, start: true, duration: true, status: true, mode: true, location: true, postalCode: true, city: true,
      clientName: true, animalName: true, animalSpecies: true, serviceName: true, visitGroupId: true,
      client: { select: { phone: true } },
    },
    orderBy: { start: "asc" },
  });
  const confirmed = appointments.filter((appointment) => appointment.status === "CONFIRMED");
  if (confirmed.length === 0) return "nothing";

  const professional = await businessProfileOf(db);
  if (!professional.email.trim()) return "no-recipient";

  if (!(await claim(db, tomorrow, now))) return "already";

  const cabinet = composeCabinetAddress(professional.address, professional.postalCode, professional.city);
  const visits: DailyDigestVisit[] = groupByVisit(confirmed).map((members) => {
    const first = members[0];
    const last = members[members.length - 1];
    const homePlace = [first.location, [first.postalCode, first.city].filter(Boolean).join(" ")].filter((part) => part && !first.location.includes(part)).join(", ") || first.location;
    return {
      start: first.start,
      end: endOf(last.start, last.duration),
      clientName: first.clientName,
      clientPhone: first.client?.phone?.trim() ?? "",
      animals: members.map((member) => (member.animalSpecies ? `${member.animalName} (${member.animalSpecies.toLocaleLowerCase("fr-FR")})` : member.animalName)).join(", "),
      services: [...new Set(members.map((member) => member.serviceName))].join(", "),
      modeLabel: first.mode === "CABINET" ? "Au cabinet" : "À domicile",
      place: first.mode === "CABINET" ? cabinet : homePlace,
    };
  });

  try {
    await getEmailProvider().send({
      to: professional.email,
      ...dailyDigestProfessionalTemplate({
        professionalFirstName: professional.firstName,
        dateLabel: formatBookingDateLabels(tomorrow).fullLabel,
        dateId: tomorrow,
        visits,
        pendingCount: appointments.length - confirmed.length,
      }),
    });
    await db.sentNotification.updateMany({ where: { kind: KIND, key: tomorrow }, data: { sentAt: now } });
    return "sent";
  } catch (error) {
    console.error("[récap du lendemain] e-mail non envoyé", error instanceof Error ? error.message : String(error));
    await db.sentNotification.deleteMany({ where: { kind: KIND, key: tomorrow, sentAt: null } });
    return "failed";
  }
}
