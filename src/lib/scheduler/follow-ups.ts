import "server-only";
import { organizationIdOf, type ScopedPrismaClient } from "@/lib/db";
import { businessProfileOf, reminderSettingsOf } from "@/lib/business-profile-actions";
import { getEmailProvider, professionalReplyTo } from "@/lib/email/provider";
import { reminderEmailTemplate } from "@/lib/email/templates";
import { emailIdentityOf } from "@/lib/email/identity";
import { logAudit } from "@/lib/audit";
import type { Prisma } from "@/generated/prisma/client";
import { fillFollowUpTemplate, followUpMessageFor, followUpRulesOf } from "@/lib/follow-up-rules";

const KIND = "FOLLOW_UP";
const STALE_CLAIM_MS = 60 * 60 * 1000;
/** Statuts d'un rendez-vous qui montrent que le client est revenu. */
const RETURN_STATUSES = ["PENDING", "CONFIRMED", "COMPLETED"] as const;

export type FollowUpRunResult = { booked: number; sent: number; failed: number };

async function claim(db: ScopedPrismaClient, key: string, now: Date): Promise<boolean> {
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

function monthsBetween(from: Date, to: Date): number {
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / (30.44 * 24 * 60 * 60 * 1000)));
}

/**
 * Relances après séance (2026-12) : d'abord, toute relance ouverte d'un
 * animal revu depuis (rendez-vous pris ou fait après la séance) passe à
 * « RDV pris » et ne partira plus ; ensuite, les relances échues partent
 * seules par e-mail, une fois chacune, avec le message de leur délai.
 */
export async function sendDueFollowUps(db: ScopedPrismaClient, now: Date = new Date()): Promise<FollowUpRunResult> {
  const result: FollowUpRunResult = { booked: 0, sent: 0, failed: 0 };

  const open = await db.reminder.findMany({
    where: { status: { in: ["DUE", "UPCOMING"] } },
    select: { id: true, animalId: true, lastConsultation: true },
  });
  if (open.length > 0) {
    const returns = await db.appointment.findMany({
      where: { animalId: { in: [...new Set(open.map((item) => item.animalId))] }, status: { in: [...RETURN_STATUSES] } },
      select: { animalId: true, date: true },
    });
    const latestByAnimal = new Map<string, number>();
    for (const appointment of returns) {
      if (!appointment.animalId) continue;
      latestByAnimal.set(appointment.animalId, Math.max(latestByAnimal.get(appointment.animalId) ?? 0, appointment.date.getTime()));
    }
    // Un rendez-vous plus d'un jour après la séance : le client est revenu.
    const booked = open.filter((item) => (latestByAnimal.get(item.animalId) ?? 0) > item.lastConsultation.getTime() + 24 * 60 * 60 * 1000).map((item) => item.id);
    if (booked.length > 0) result.booked = (await db.reminder.updateMany({ where: { id: { in: booked }, status: { in: ["DUE", "UPCOMING"] } }, data: { status: "BOOKED" } })).count;
  }

  const settings = await reminderSettingsOf(db);
  if (settings.followUpAutoSend === false) return result;
  // Premier passage : on note la mise en service. Les relances qui
  // attendaient déjà restent à envoyer à la main, pour qu'aucun client ne
  // reçoive d'un coup un e-mail oublié depuis des mois.
  if (!settings.followUpAutoSince) {
    const profile = await db.businessProfile.findFirst({ select: { id: true } });
    if (profile) await db.businessProfile.update({ where: { id: profile.id }, data: { reminderSettings: { ...settings, followUpAutoSince: now.toISOString() } as unknown as Prisma.InputJsonValue } });
    return result;
  }

  const due = await db.reminder.findMany({
    where: { status: "DUE", createdAt: { gte: new Date(settings.followUpAutoSince) }, dueDate: { lte: now } },
    include: { client: true, animal: true },
    take: 50,
  });
  if (due.length === 0) return result;

  const professional = await businessProfileOf(db);
  const identity = await emailIdentityOf(db, professional);
  const rules = followUpRulesOf(settings);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const bookingUrl = `${appUrl}/reserver/${professional.slug}`;
  const organizationId = organizationIdOf(db);

  for (const reminder of due) {
    // Pas d'adresse ou fiche archivée : la relance reste dans « Relances », à traiter à la main.
    if (!reminder.client.email || reminder.client.archivedAt) continue;
    if (!(await claim(db, reminder.id, now))) continue;
    const months = monthsBetween(reminder.lastConsultation, reminder.dueDate);
    const message = fillFollowUpTemplate(followUpMessageFor(rules, months, settings.messageTemplate), {
      firstName: reminder.client.firstName,
      animalName: reminder.animal.name,
      delay: `${months} mois`,
      bookingUrl,
    });
    try {
      await getEmailProvider().send({ to: reminder.client.email, ...reminderEmailTemplate({ identity, professionalCompany: professional.company, message, followUp: { animalName: reminder.animal.name, lastSession: reminder.lastConsultation } }), replyTo: professionalReplyTo(professional) });
      await db.reminder.update({ where: { id: reminder.id }, data: { status: "SENT" } });
      await db.sentNotification.updateMany({ where: { kind: KIND, key: reminder.id }, data: { sentAt: now } });
      await logAudit({ userId: null, impersonatorId: null, organizationId, action: "REMINDER_SENT", entityType: "Reminder", entityId: reminder.id, metadata: { source: "automatic" } });
      result.sent += 1;
    } catch (error) {
      await db.sentNotification.deleteMany({ where: { kind: KIND, key: reminder.id, sentAt: null } });
      result.failed += 1;
      console.error("[relances] envoi automatique échoué", { reminderId: reminder.id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return result;
}
