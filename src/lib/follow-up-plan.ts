import "server-only";
import type { ScopedPrismaClient } from "@/lib/db";
import { reminderSettingsOf } from "@/lib/business-profile-actions";
import { delayText, followUpDelaysFor, followUpRulesOf, type FollowUpDelay } from "@/lib/follow-up-rules";
import { parseDateIdToLocalNoon } from "@/lib/booking-validation";
import type { ReminderDelay as DbReminderDelay } from "@/generated/prisma/client";

export type FollowUpLabel = "3 mois" | "6 mois" | "12 mois" | "Date personnalisée";
/** `text` : le délai lisible (« 6 mois », « 3 semaines »). */
export type PlannedFollowUp = { text: string; delay: FollowUpLabel; dueDate: string };

// « Délai général » n'y figure pas : la prestation suit alors les réglages.
const SERVICE_MONTHS: Record<string, number | null> = { "3 mois": 3, "6 mois": 6, "12 mois": 12, Aucun: null };
const LABELS: Record<number, FollowUpLabel> = { 3: "3 mois", 6: "6 mois", 12: "12 mois" };
const DB_DELAYS: Record<FollowUpLabel, DbReminderDelay> = { "3 mois": "THREE_MONTHS", "6 mois": "SIX_MONTHS", "12 mois": "TWELVE_MONTHS", "Date personnalisée": "CUSTOM" };

function addDelay(date: Date, delay: FollowUpDelay): string {
  const next = new Date(date);
  if (delay.unit === "mois") next.setUTCMonth(next.getUTCMonth() + delay.amount);
  else next.setUTCDate(next.getUTCDate() + delay.amount * (delay.unit === "semaines" ? 7 : 1));
  return next.toISOString().slice(0, 10);
}

/**
 * Les relances d'une séance : celles des réglages, la première au délai
 * conseillé de la prestation (« Aucun » : pas de relance). Une prestation
 * introuvable suit les réglages seuls.
 */
export async function followUpPlanFor(db: ScopedPrismaClient, appointment: { date: Date; serviceName: string }): Promise<PlannedFollowUp[]> {
  const [settings, service] = await Promise.all([
    reminderSettingsOf(db),
    db.service.findFirst({ where: { name: appointment.serviceName }, select: { suggestedReminder: true } }),
  ]);
  const serviceMonths = service ? SERVICE_MONTHS[service.suggestedReminder] : undefined;
  return followUpDelaysFor(followUpRulesOf(settings), serviceMonths).map((delay) => ({
    text: delayText(delay),
    delay: (delay.unit === "mois" ? LABELS[delay.amount] : undefined) ?? "Date personnalisée",
    dueDate: addDelay(appointment.date, delay),
  }));
}

/**
 * Programme les relances d'une séance réalisée automatiquement. Une relance
 * déjà ouverte pour l'animal à la même date n'est pas doublée.
 */
export async function scheduleFollowUps(db: ScopedPrismaClient, appointment: { clientId: string; animalId: string; date: Date; serviceName: string }): Promise<number> {
  const plan = await followUpPlanFor(db, appointment);
  let created = 0;
  for (const item of plan) {
    const dueDate = parseDateIdToLocalNoon(item.dueDate);
    const existing = await db.reminder.findFirst({ where: { animalId: appointment.animalId, dueDate, status: { in: ["DUE", "UPCOMING"] } }, select: { id: true } });
    if (existing) continue;
    await db.reminder.create({ data: { clientId: appointment.clientId, animalId: appointment.animalId, lastConsultation: appointment.date, dueDate, delay: DB_DELAYS[item.delay], status: "UPCOMING" } });
    created += 1;
  }
  return created;
}
