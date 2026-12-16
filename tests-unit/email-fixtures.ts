/**
 * Un exemple de chaque e-mail, avec des valeurs pièges (balises, guillemets)
 * là où un client ou un professionnel peut écrire. Partagé par les tests des
 * gabarits.
 */
import type * as Templates from "../src/lib/email/templates";
import type { EmailIdentity } from "../src/lib/email/design";

type Module = typeof Templates;
type Rendered = { subject: string; html: string; text: string };

export const TRAP = `<script>alert("x")</script>`;

export function trapIdentity(theme: EmailIdentity["theme"]): EmailIdentity {
  return {
    name: `Pauline ${TRAP}`,
    subtitle: `Ostéopathe "animalier" ${TRAP}`,
    photoUrl: `https://exemple.fr/photo.jpg?a="b"${TRAP}`,
    initials: "PF",
    theme,
  };
}

const appointment = {
  clientFirstName: `Camille ${TRAP}`,
  animalName: "Nova",
  serviceName: "Ostéopathie canine",
  dateLabel: "Lundi 22 décembre",
  time: "10:30",
  modeLabel: "Au cabinet",
  locationLabel: "24 rue des Carmes, 76000 Rouen",
  professionalFirstName: "Pauline",
  professionalCompany: "PF Ostéo & Animale",
  professionalPhone: "06 12 34 56 78",
  bookingUrl: "https://exemple.fr/reserver/pauline",
};

/** Les 19 e-mails, chacun rendu une fois ; `identity` passé aux gabarits clients qui l'acceptent. */
export function renderAll(mod: Module, identity?: EmailIdentity): Array<[name: string, email: Rendered]> {
  const withIdentity = identity ? { identity } : {};
  return [
    ["passwordReset", mod.passwordResetTemplate("https://exemple.fr/reinitialiser?jeton=abc")],
    ["invitation", mod.invitationTemplate({ url: "https://exemple.fr/invitation?jeton=abc", organizationName: `Cabinet ${TRAP}`, validityDays: 7 })],
    ["deletionScheduled", mod.deletionScheduledTemplate({ organizationName: `Cabinet ${TRAP}`, dateLabel: "15 janvier 2027" })],
    ["assistanceStarted", mod.assistanceStartedTemplate({ organizationName: "Cabinet", assistedName: "Pauline", reason: `Aide ${TRAP}`, untilLabel: "16 h" })],
    ["twoFactorCode", mod.twoFactorCodeTemplate("123456")],
    ["bookingRequestClient", mod.bookingRequestClientTemplate({ ...appointment, ...withIdentity, totalPrice: 60, reference: "AB12", slotLabels: ["Lundi 22 décembre à 10:30", "Mardi 23 décembre à 14:00"] })],
    ["bookingRequestProfessional", mod.bookingRequestProfessionalTemplate({ professionalFirstName: "Pauline", clientName: `Camille ${TRAP}`, clientPhone: "0612345678", clientEmail: "camille@example.com", animalName: "Nova", animalSpecies: "Chien", serviceName: "Ostéopathie canine", dateLabel: "Lundi 22 décembre", time: "10:30", modeLabel: "Au cabinet", locationLabel: "Rouen", notes: `Boiterie ${TRAP}` })],
    ["reminderEmail", mod.reminderEmailTemplate({ professionalCompany: "PF Ostéo", message: `Il est temps de revoir Nova ${TRAP} https://exemple.fr/reserver` })],
    ["appointmentConfirmed", mod.appointmentConfirmedClientTemplate({ ...appointment, ...withIdentity })],
    ["appointmentReminder", mod.appointmentReminderClientTemplate({ ...appointment, ...withIdentity })],
    ["appointmentDeclined", mod.appointmentDeclinedClientTemplate({ ...appointment, ...withIdentity })],
    ["appointmentCancelled", mod.appointmentCancelledClientTemplate({ ...appointment, ...withIdentity })],
    ["appointmentRescheduled", mod.appointmentRescheduledClientTemplate({ ...appointment, ...withIdentity })],
    ["appointmentPlaceChanged", mod.appointmentPlaceChangedClientTemplate({ ...appointment, ...withIdentity })],
    ["verificationApproved", mod.verificationApprovedTemplate({ organizationName: `Cabinet ${TRAP}`, slug: "pauline" })],
    ["verificationRejected", mod.verificationRejectedTemplate({ organizationName: "Cabinet", reason: `Numéro illisible ${TRAP}` })],
    ["verificationRequested", mod.verificationRequestedTemplate({ organizationName: "Cabinet", profession: "Ostéopathe", registrationNumber: `RNA ${TRAP}` })],
    ["requestExpiredClient", mod.requestExpiredClientTemplate({ clientFirstName: "Camille", animalName: "Nova", professionalFirstName: "Pauline", professionalCompany: "PF Ostéo", professionalPhone: "", bookingUrl: "https://exemple.fr/reserver/pauline", ...withIdentity })],
    ["requestExpiredProfessional", mod.requestExpiredProfessionalTemplate({ professionalFirstName: "Pauline", clientName: "Camille", animalName: "Nova", slotLabels: ["Lundi 22 décembre à 10:30"] })],
  ];
}
