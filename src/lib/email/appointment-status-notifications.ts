import "server-only";
import type { ScopedPrismaClient } from "@/lib/db";
import { businessProfileOf } from "@/lib/business-profile-actions";
import { getEmailProvider, professionalReplyTo } from "@/lib/email/provider";
import { emailIdentityOf } from "@/lib/email/identity";
import { buildIcsContent, formatBookingDateLabels } from "@/lib/booking-validation";
import { composeCabinetAddress } from "@/lib/cabinet-address";
import {
  appointmentCancelledClientTemplate,
  appointmentConfirmedClientTemplate,
  appointmentDeclinedClientTemplate,
  appointmentPlaceChangedClientTemplate,
  appointmentRescheduledClientTemplate,
  appointmentReminderClientTemplate,
  type AppointmentEmailParams,
} from "@/lib/email/templates";
import type { EmailMessage } from "@/lib/email/provider";
import type { AppointmentMode } from "@/data/appointments";

function bookingUrl(slug: string): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${appUrl}/reserver/${slug}`;
}

export type AppointmentEmailSnapshot = {
  id: string;
  date: string;
  start: string;
  duration: number;
  mode: AppointmentMode;
  location: string;
  animalName: string;
  serviceName: string;
  /** Visite multi-animaux résumée en un envoi (chantier C6) : plusieurs animaux. */
  animalCount?: number;
};

type TemplateBuilder = (params: AppointmentEmailParams) => Pick<EmailMessage, "subject" | "html" | "text">;

/**
 * Best-effort et jamais bloquant : le rendez-vous est déjà mis à jour en
 * base au moment de l'appel (par updateAppointmentStatusAction ou
 * saveAppointmentAction) — un échec d'envoi ne doit jamais remettre en
 * cause une action déjà effectuée, seulement être journalisé. Ne fait rien
 * si `clientId` est vide : un rendez-vous créé en mode "animal libre" côté
 * agenda interne n'a pas de fiche Client, donc pas d'email à qui écrire.
 */
/**
 * Résultat d'un envoi : le rappel automatique a besoin de distinguer « pas
 * d'adresse » (inutile de réessayer) d'un échec d'envoi (à retenter).
 */
export type AppointmentEmailOutcome = "sent" | "no-recipient" | "failed";

async function sendAppointmentEmail(db: ScopedPrismaClient, clientId: string | null, appointment: AppointmentEmailSnapshot, build: TemplateBuilder, attachIcs: boolean): Promise<AppointmentEmailOutcome> {
  if (!clientId) return "no-recipient";

  try {
    const [client, professional] = await Promise.all([
      db.client.findUnique({ where: { id: clientId }, select: { email: true, firstName: true } }),
      businessProfileOf(db),
    ]);
    if (!client || !client.email.trim()) return "no-recipient";
    // Photo, nom et couleurs du professionnel ; ne lève jamais.
    const identity = await emailIdentityOf(db, professional);

    const dateLabel = formatBookingDateLabels(appointment.date).fullLabel;
    const modeLabelText = appointment.mode === "cabinet" ? "Au cabinet" : "À domicile";
    const params: AppointmentEmailParams = {
      identity,
      clientFirstName: client.firstName,
      animalName: appointment.animalName,
      animalCount: appointment.animalCount ?? 1,
      serviceName: appointment.serviceName,
      dateLabel,
      time: appointment.start,
      modeLabel: modeLabelText,
      // Au cabinet : l'adresse complète. Masquée sur la page publique
      // (SEC-15), c'est par ce message que le client la reçoit.
      locationLabel: appointment.mode === "home"
        ? appointment.location
        : composeCabinetAddress(professional.address, professional.postalCode, professional.city),
      professionalFirstName: professional.firstName,
      professionalCompany: professional.company,
      professionalPhone: professional.phone,
      bookingUrl: bookingUrl(professional.slug),
    };

    const message = build(params);
    const attachments = attachIcs
      ? [{
          filename: "rendez-vous.ics",
          contentType: "text/calendar",
          base64Content: Buffer.from(
            buildIcsContent({
              uid: `${appointment.id}@animeo.app`,
              dateId: appointment.date,
              start: appointment.start,
              durationMinutes: appointment.duration,
              summary: `${appointment.serviceName} — ${appointment.animalName}`,
              description: `Rendez-vous avec ${professional.firstName} ${professional.lastName} (${professional.company}).`,
              location: appointment.mode === "cabinet" ? `${professional.address}, ${professional.city}` : appointment.location,
            }),
            "utf8",
          ).toString("base64"),
        }]
      : undefined;

    await getEmailProvider().send({ to: client.email, ...message, attachments, replyTo: professionalReplyTo(professional) });
    return "sent";
  } catch (error) {
    console.error("[email] Échec de l'envoi d'une notification de rendez-vous", error);
    return "failed";
  }
}

export async function notifyAppointmentConfirmed(db: ScopedPrismaClient, clientId: string | null, appointment: AppointmentEmailSnapshot): Promise<void> {
  await sendAppointmentEmail(db, clientId, appointment, appointmentConfirmedClientTemplate, true);
}

export async function notifyAppointmentDeclined(db: ScopedPrismaClient, clientId: string | null, appointment: AppointmentEmailSnapshot): Promise<void> {
  await sendAppointmentEmail(db, clientId, appointment, appointmentDeclinedClientTemplate, false);
}

export async function notifyAppointmentCancelled(db: ScopedPrismaClient, clientId: string | null, appointment: AppointmentEmailSnapshot): Promise<void> {
  await sendAppointmentEmail(db, clientId, appointment, appointmentCancelledClientTemplate, false);
}

export async function notifyAppointmentPlaceChanged(db: ScopedPrismaClient, clientId: string | null, appointment: AppointmentEmailSnapshot): Promise<void> {
  await sendAppointmentEmail(db, clientId, appointment, appointmentPlaceChangedClientTemplate, true);
}

export async function notifyAppointmentRescheduled(db: ScopedPrismaClient, clientId: string | null, appointment: AppointmentEmailSnapshot): Promise<void> {
  await sendAppointmentEmail(db, clientId, appointment, appointmentRescheduledClientTemplate, true);
}

/** Rappel avant le rendez-vous, avec l'événement en pièce jointe. */
export function sendAppointmentReminder(db: ScopedPrismaClient, clientId: string | null, appointment: AppointmentEmailSnapshot, personalMessage = ""): Promise<AppointmentEmailOutcome> {
  const build: TemplateBuilder = (params) => appointmentReminderClientTemplate({ ...params, personalMessage });
  return sendAppointmentEmail(db, clientId, appointment, build, true);
}
