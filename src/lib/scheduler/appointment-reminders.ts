import "server-only";
import type { ScopedPrismaClient } from "@/lib/db";
import { businessProfileOf, reminderSettingsOf } from "@/lib/business-profile-actions";
import { sendAppointmentReminder, type AppointmentEmailSnapshot } from "@/lib/email/appointment-status-notifications";
import { getEmailProvider } from "@/lib/email/provider";
import { appointmentReminderProfessionalTemplate } from "@/lib/email/templates";
import { LEGACY_RULE_ID, delayLabel, dueRules, reminderRulesOf } from "@/lib/appointment-reminders";
import { formatBookingDateLabels } from "@/lib/booking-validation";
import { composeCabinetAddress } from "@/lib/cabinet-address";
import type { AppointmentReminderRule } from "@/data/settings";
import { parisDateId, parisWallTimeToDate } from "@/lib/paris-time";
import { groupByVisit, visitSummary } from "@/lib/visit-group";

export type AppointmentRemindersResult = { enabled: boolean; sent: number; failed: number; withoutEmail: number };

/**
 * Envoie le rappel des rendez-vous qui approchent.
 *
 * Réglé dans Paramètres › Rappels : un ou plusieurs rappels (2026-12),
 * chacun avec son délai, son destinataire (le client ou le professionnel)
 * et un mot facultatif. La fenêtre de rendez-vous annonçait déjà « un rappel est envoyé
 * automatiquement » — sans que rien ne l'envoie. C'est ce qui le fait.
 *
 * Appelée chaque heure par le planificateur : un rendez-vous reçoit son
 * rappel dans l'heure qui suit l'entrée dans la fenêtre. Seuls les
 * rendez-vous confirmés sont rappelés — une demande pas encore acceptée ne
 * doit pas être présentée au client comme un rendez-vous acquis.
 *
 * Sans session : le cabinet est passé en argument par le planificateur, qui
 * les parcourt tous — chacun a ses propres réglages.
 *
 * Jamais deux fois : chaque rendez-vous est « réservé » en base
 * (reminderClaimedAt) avant l'envoi, par une écriture conditionnelle, puis
 * marqué envoyé (reminderSentAt) une fois l'e-mail parti. Si l'envoi échoue,
 * la réservation est levée et le passage suivant réessaie ; s'il n'y a pas
 * d'adresse, le rappel est tenu pour fait, inutile de réessayer chaque heure.
 * Jamais perdu (FONC-10) : une réservation de plus d'une heure — le serveur
 * s'est arrêté entre la réservation et l'envoi — est reprise.
 *
 * Une visite multi-animaux (chantier C6) ne reçoit qu'un rappel, qui liste
 * les animaux : ses rendez-vous sont réservés et levés ensemble.
 */
const KIND = "APPOINTMENT_REMINDER";
const STALE_CLAIM_MS = 60 * 60 * 1000;

/** Réserve un envoi de règle ; faux s'il est déjà parti ou en cours ailleurs. */
async function claimRule(db: ScopedPrismaClient, key: string, now: Date): Promise<boolean> {
  try {
    await db.sentNotification.create({ data: { kind: KIND, key, claimedAt: now } });
    return true;
  } catch {
    const { count } = await db.sentNotification.updateMany({
      where: { kind: KIND, key, sentAt: null, claimedAt: { lt: new Date(now.getTime() - STALE_CLAIM_MS) } },
      data: { claimedAt: now },
    });
    return count > 0;
  }
}

export async function sendDueAppointmentReminders(db: ScopedPrismaClient, now: Date = new Date()): Promise<AppointmentRemindersResult> {
  const settings = await reminderSettingsOf(db);
  const rules = reminderRulesOf(settings);
  const result: AppointmentRemindersResult = { enabled: rules.length > 0, sent: 0, failed: 0, withoutEmail: 0 };
  if (rules.length === 0) return result;

  const maxHours = Math.max(...rules.map((rule) => rule.hoursBefore));
  const candidates = await db.appointment.findMany({
    where: {
      status: "CONFIRMED",
      date: { gte: new Date(`${parisDateId(now)}T00:00:00.000Z`), lte: new Date(`${parisDateId(now, Math.ceil(maxHours / 24) + 1)}T00:00:00.000Z`) },
    },
    select: {
      id: true, date: true, start: true, duration: true, mode: true, location: true, postalCode: true, city: true,
      animalName: true, serviceName: true, clientId: true, clientName: true, visitGroupId: true, reminderSentAt: true, reminderClaimedAt: true,
      client: { select: { phone: true } },
    },
  });

  // Une visite par jour : son identifiant ne suffit pas à lui seul si un
  // rendez-vous du lot a été déplacé à un autre jour.
  const byDay = new Map<string, typeof candidates>();
  for (const appointment of candidates) {
    const dateId = appointment.date.toISOString().slice(0, 10);
    byDay.set(dateId, [...(byDay.get(dateId) ?? []), appointment]);
  }

  let professional: Awaited<ReturnType<typeof businessProfileOf>> | null = null;
  const tally = (outcome: "sent" | "no-recipient" | "failed") => {
    if (outcome === "sent") result.sent += 1;
    else if (outcome === "no-recipient") result.withoutEmail += 1;
    else result.failed += 1;
  };

  for (const [dateId, appointments] of byDay) {
    for (const members of groupByVisit(appointments)) {
      const first = members[0];
      const hoursUntil = (parisWallTimeToDate(dateId, first.start).getTime() - now.getTime()) / (60 * 60 * 1000);
      const summary = visitSummary(members);
      const snapshot: AppointmentEmailSnapshot = {
        id: summary.id,
        date: dateId,
        start: summary.start,
        duration: summary.duration,
        mode: first.mode === "CABINET" ? "cabinet" : "home",
        location: first.location,
        animalName: summary.animalName,
        serviceName: summary.serviceName,
        animalCount: summary.animalCount,
      };

      for (const rule of dueRules(rules, hoursUntil)) {
        if (rule.id === LEGACY_RULE_ID) {
          const legacy = await sendLegacyReminder(db, members, snapshot, rule, now);
          if (legacy) tally(legacy);
          continue;
        }
        // Clé liée à l'horaire : un rendez-vous déplacé reçoit de nouveau ses rappels.
        const key = `${rule.id}:${summary.id}:${dateId}T${first.start}`;
        if (!(await claimRule(db, key, now))) continue;
        let outcome: "sent" | "no-recipient" | "failed";
        if (rule.recipient === "client") {
          outcome = await sendAppointmentReminder(db, first.clientId, snapshot, rule.message);
        } else {
          professional ??= await businessProfileOf(db);
          outcome = await sendProfessionalReminder(professional, first, snapshot, rule);
        }
        if (outcome === "failed") await db.sentNotification.deleteMany({ where: { kind: KIND, key, sentAt: null } });
        else await db.sentNotification.updateMany({ where: { kind: KIND, key }, data: { sentAt: now } });
        tally(outcome);
      }
    }
  }

  return result;
}

type ReminderMember = { id: string; clientId: string | null; clientName: string; mode: string; location: string; postalCode: string | null; city: string | null; reminderSentAt: Date | null; reminderClaimedAt: Date | null; client: { phone: string } | null };

/**
 * Le rappel d'avant les rappels multiples : suivi sur le rendez-vous même
 * (reminderSentAt), comme avant, pour qu'aucun rendez-vous déjà rappelé ne le
 * soit une seconde fois au passage à la nouvelle version.
 */
async function sendLegacyReminder(db: ScopedPrismaClient, members: ReminderMember[], snapshot: AppointmentEmailSnapshot, rule: AppointmentReminderRule, now: Date): Promise<"sent" | "no-recipient" | "failed" | null> {
  const staleBefore = new Date(now.getTime() - STALE_CLAIM_MS);
  if (members.some((member) => member.reminderSentAt)) return null;
  const unclaimed = { OR: [{ reminderClaimedAt: null }, { reminderClaimedAt: { lt: staleBefore } }] };
  const ids = members.map((member) => member.id);
  const claimed = await db.appointment.updateMany({ where: { id: { in: ids }, reminderSentAt: null, ...unclaimed }, data: { reminderClaimedAt: now } });
  if (claimed.count === 0) return null;

  const outcome = await sendAppointmentReminder(db, members[0].clientId, snapshot, rule.message);
  if (outcome === "failed") await db.appointment.updateMany({ where: { id: { in: ids } }, data: { reminderClaimedAt: null } });
  else await db.appointment.updateMany({ where: { id: { in: ids } }, data: { reminderSentAt: now, reminderClaimedAt: null } });
  return outcome;
}

async function sendProfessionalReminder(professional: Awaited<ReturnType<typeof businessProfileOf>>, first: ReminderMember, snapshot: AppointmentEmailSnapshot, rule: AppointmentReminderRule): Promise<"sent" | "no-recipient" | "failed"> {
  if (!professional.email.trim()) return "no-recipient";
  const homePlace = [first.location, [first.postalCode, first.city].filter(Boolean).join(" ")].filter((part) => part && !first.location.includes(part)).join(", ") || first.location;
  try {
    await getEmailProvider().send({
      to: professional.email,
      ...appointmentReminderProfessionalTemplate({
        professionalFirstName: professional.firstName,
        delayLabel: delayLabel(rule.hoursBefore),
        dateLabel: formatBookingDateLabels(snapshot.date).fullLabel,
        dateId: snapshot.date,
        time: snapshot.start,
        clientName: first.clientName,
        clientPhone: first.client?.phone?.trim() ?? "",
        animalName: snapshot.animalName,
        serviceName: snapshot.serviceName,
        modeLabel: snapshot.mode === "cabinet" ? "Au cabinet" : "À domicile",
        place: snapshot.mode === "cabinet" ? composeCabinetAddress(professional.address, professional.postalCode, professional.city) : homePlace,
        personalMessage: rule.message,
      }),
    });
    return "sent";
  } catch (error) {
    console.error("[rappels] rappel au professionnel non envoyé", error instanceof Error ? error.message : String(error));
    return "failed";
  }
}
