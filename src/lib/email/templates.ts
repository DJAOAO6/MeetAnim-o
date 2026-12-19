import type { EmailMessage } from "@/lib/email/provider";
import {
  PLATFORM_THEME,
  appUrl,
  button,
  choicesList,
  codeBlock,
  dateCard,
  detailsTable,
  directionsUrl,
  escapeHtml,
  fallbackLink,
  layout,
  mutedParagraph,
  paragraph,
  progressSteps,
  timeLabel,
  type EmailIdentity,
} from "@/lib/email/design";

type EmailContent = Pick<EmailMessage, "subject" | "html" | "text">;

// replyReachesSupport : faux quand la réponse est dirigée ailleurs (ex. vers le
// client pour une notification de réservation), l'aide passe alors par l'adresse.
function platformFooter(replyReachesSupport = true): string {
  const help = replyReachesSupport ? "Besoin d'aide ? Répondez simplement à cet email." : "Besoin d'aide ? Écrivez à support@1002pattes.fr.";
  return `1002 Pattes — l'agenda des professionnels du soin animal<br>${help}`;
}

/**
 * Le droit de s'opposer (RGPD-17) : rappels et relances partent sans que le
 * client les demande à chaque fois. Répondre écrit au professionnel (en-tête
 * Reply-To), qui peut alors archiver la fiche.
 */
const OPT_OUT_TEXT = "Vous ne souhaitez plus recevoir ces messages ? Répondez à cet email pour le dire.";

function professionalFooter(professionalCompany: string, professionalPhone: string, optOut = false): string {
  const phone = professionalPhone.trim() ? ` · ${escapeHtml(professionalPhone)}` : "";
  return `${escapeHtml(professionalCompany)}${phone}<br>Envoyé via 1002 Pattes — répondez à cet email pour écrire directement au professionnel.${optOut ? `<br>${OPT_OUT_TEXT}` : ""}`;
}

function contactLine(professionalFirstName: string, professionalPhone: string): { text: string; html: string } {
  if (!professionalPhone.trim()) {
    return { text: `Pour toute question, répondez simplement à cet email.`, html: `Pour toute question, répondez simplement à cet email.` };
  }
  return {
    text: `Pour toute question, contactez ${professionalFirstName} au ${professionalPhone} ou répondez à cet email.`,
    html: `Pour toute question, contactez ${escapeHtml(professionalFirstName)} au <strong>${escapeHtml(professionalPhone)}</strong> ou répondez simplement à cet email.`,
  };
}

/** « Appeler Pauline », quand le professionnel a un téléphone. */
function callButton(theme: EmailIdentity["theme"], professionalFirstName: string, professionalPhone: string): string {
  const phone = professionalPhone.trim();
  return phone ? button(theme, `tel:${phone.replace(/\s+/g, "")}`, `Appeler ${professionalFirstName}`, "secondary") : "";
}

/** Au cabinet, avec l'adresse : l'itinéraire est ce dont le client a besoin. */
function placeButton(theme: EmailIdentity["theme"], modeLabel: string, locationLabel: string): string {
  return modeLabel === "Au cabinet" && locationLabel ? button(theme, directionsUrl(locationLabel), "Voir l’itinéraire") : "";
}

/** « Au cabinet, 24 rue des Carmes, 76000 Rouen » */
function placeLine(modeLabel: string, locationLabel: string): string {
  return locationLabel ? `${modeLabel}, ${locationLabel}` : modeLabel;
}

function modeValue(modeLabel: string, locationLabel: string): string {
  return locationLabel ? `${modeLabel} — ${locationLabel}` : modeLabel;
}

/** « le jeudi 17 décembre » : pas de majuscule au milieu d'une phrase (décision de Loïc, 16 décembre 2026). */
function inSentence(dateLabel: string): string {
  return dateLabel.charAt(0).toLocaleLowerCase("fr-FR") + dateLabel.slice(1);
}

export function passwordResetTemplate(resetUrl: string): EmailContent {
  return {
    subject: "Réinitialisation de votre mot de passe 1002 Pattes",
    text: `Bonjour,\n\nVous avez demandé la réinitialisation de votre mot de passe 1002 Pattes.\n\nChoisissez un nouveau mot de passe avec ce lien (valable 30 minutes) :\n${resetUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet email : votre mot de passe actuel reste inchangé.`,
    html: layout({
      preheader: "Choisissez un nouveau mot de passe, lien valable 30 minutes.",
      title: "Réinitialisation du mot de passe",
      body: [
        paragraph("Bonjour,"),
        paragraph("Vous avez demandé la réinitialisation de votre mot de passe 1002 Pattes. Cliquez sur le bouton ci-dessous pour en choisir un nouveau."),
        button(PLATFORM_THEME, resetUrl, "Choisir un nouveau mot de passe"),
        paragraph(`Ce lien est valable <strong>30 minutes</strong>.`),
        mutedParagraph("Si vous n'êtes pas à l'origine de cette demande, ignorez cet email : votre mot de passe actuel reste inchangé."),
        fallbackLink(PLATFORM_THEME, resetUrl),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}

/**
 * Invitation à ouvrir un cabinet. Le lien est à usage unique et nominatif :
 * le suivre prouve que l'on détient cette adresse, qui devient celle du
 * compte administrateur du cabinet.
 */
export function invitationTemplate(params: { url: string; organizationName: string; validityDays: number }): EmailContent {
  const { url, organizationName, validityDays } = params;
  return {
    subject: "Votre invitation à ouvrir votre espace 1002 Pattes",
    text: `Bonjour,

Vous êtes invité(e) à ouvrir l'espace professionnel « ${organizationName} » sur 1002 Pattes : agenda, clients, tournées et page de réservation en ligne.

Créez votre compte avec ce lien (valable ${validityDays} jours, utilisable une seule fois) :
${url}

Si vous n'attendiez pas cette invitation, ignorez cet email : aucun compte ne sera créé.`,
    html: layout({
      preheader: `Ouvrez votre espace 1002 Pattes, lien valable ${validityDays} jours.`,
      title: "Votre espace vous attend",
      body: [
        paragraph("Bonjour,"),
        paragraph(`Vous êtes invité(e) à ouvrir l’espace professionnel <strong>${escapeHtml(organizationName)}</strong> sur 1002 Pattes : agenda, clients, tournées et page de réservation en ligne.`),
        button(PLATFORM_THEME, url, "Créer mon compte"),
        paragraph(`Ce lien est valable <strong>${validityDays} jours</strong> et ne sert qu’une fois.`),
        mutedParagraph("Si vous n'attendiez pas cette invitation, ignorez cet email : aucun compte ne sera créé."),
        fallbackLink(PLATFORM_THEME, url),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}

/**
 * Effacement programmé d'un espace (C9) : la date, et comment l'annuler ou
 * récupérer ses données avant. Pas de lien de connexion : l'espace est
 * suspendu, c'est par le support que tout passe.
 */
export function deletionScheduledTemplate(params: { organizationName: string; dateLabel: string; supportEmail?: string }): EmailContent {
  const { organizationName, dateLabel } = params;
  const contact = params.supportEmail?.trim() || "le support de 1002 Pattes";
  return {
    subject: `Votre espace 1002 Pattes sera supprimé le ${inSentence(dateLabel)}`,
    text: `Bonjour,

L'espace professionnel « ${organizationName} » sur 1002 Pattes sera définitivement supprimé le ${inSentence(dateLabel)}, avec toutes ses données : clients, animaux, rendez-vous, documents et comptes.

D'ici là, l'espace est suspendu. Pour annuler la suppression ou récupérer une copie de vos données, contactez ${contact} avant cette date.

Passé ce délai, l'effacement est définitif.`,
    html: layout({
      preheader: `Suppression prévue le ${inSentence(dateLabel)}. Contactez-nous avant pour l'annuler ou récupérer vos données.`,
      title: "Suppression de votre espace",
      status: { tone: "stopped", label: "Action possible avant cette date" },
      body: [
        paragraph("Bonjour,"),
        paragraph(`L’espace professionnel <strong>${escapeHtml(organizationName)}</strong> sur 1002 Pattes sera définitivement supprimé le <strong>${escapeHtml(inSentence(dateLabel))}</strong>, avec toutes ses données : clients, animaux, rendez-vous, documents et comptes.`),
        paragraph(`D’ici là, l’espace est suspendu. Pour annuler la suppression ou récupérer une copie de vos données, contactez ${escapeHtml(contact)} avant cette date.`),
        mutedParagraph("Passé ce délai, l’effacement est définitif."),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}

/**
 * La plateforme entre dans un espace pour aider (RGPD-11) : ses
 * administrateurs en sont prévenus à chaque fois, avec le motif. Avant, ils
 * ne le découvraient qu'en ouvrant leur journal.
 */
export function assistanceStartedTemplate(params: { organizationName: string; assistedName: string; reason: string; untilLabel: string }): EmailContent {
  const { organizationName, assistedName, reason, untilLabel } = params;
  return {
    subject: `L’équipe 1002 Pattes intervient dans votre espace`,
    text: `Bonjour,

L'équipe de 1002 Pattes vient d'ouvrir une assistance dans votre espace « ${organizationName} », au nom de ${assistedName}, jusqu'à ${untilLabel} au plus tard.

Motif indiqué : ${reason}

Chaque action faite pendant l'assistance est inscrite au journal de votre espace (Administration › Journal). Si vous n'êtes pas à l'origine de cette demande, répondez à cet email.`,
    html: layout({
      preheader: `Assistance ouverte dans votre espace jusqu’à ${untilLabel}.`,
      title: "Assistance dans votre espace",
      status: { tone: "info", label: "Pour votre information" },
      body: [
        paragraph("Bonjour,"),
        paragraph(`L’équipe de 1002 Pattes vient d’ouvrir une assistance dans votre espace <strong>${escapeHtml(organizationName)}</strong>, au nom de ${escapeHtml(assistedName)}, jusqu’à <strong>${escapeHtml(untilLabel)}</strong> au plus tard.`),
        detailsTable(PLATFORM_THEME, [["Motif", reason]]),
        paragraph("Chaque action faite pendant l’assistance est inscrite au journal de votre espace (Administration › Journal)."),
        mutedParagraph("Si vous n’êtes pas à l’origine de cette demande, répondez à cet email."),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}

export function twoFactorCodeTemplate(code: string): EmailContent {
  return {
    // Pas le code dans le sujet (SEC-29) : il s'affiche sur un écran
    // verrouillé et finissait dans les journaux du serveur sans Mailjet.
    subject: "Votre code de connexion 1002 Pattes",
    text: `Votre code de connexion 1002 Pattes est : ${code}\n\nIl est valable 10 minutes et à usage unique. Si vous n'êtes pas à l'origine de cette tentative de connexion, ignorez cet email et pensez à changer votre mot de passe.`,
    html: layout({
      preheader: `Votre code de connexion : ${code}`,
      title: "Votre code de connexion",
      body: [
        paragraph("Saisissez ce code pour terminer votre connexion à 1002 Pattes :"),
        codeBlock(PLATFORM_THEME, code),
        paragraph(`Il est valable <strong>10 minutes</strong> et à usage unique.`),
        mutedParagraph("Si vous n'êtes pas à l'origine de cette tentative de connexion, ignorez cet email et pensez à changer votre mot de passe."),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}

export type BookingRequestClientParams = {
  identity?: EmailIdentity;
  clientFirstName: string;
  animalName: string;
  serviceName: string;
  dateLabel: string;
  time: string;
  modeLabel: string;
  locationLabel: string;
  professionalFirstName: string;
  professionalCompany: string;
  professionalPhone: string;
  totalPrice: number;
  reference: string;
  /** Demande à plusieurs horaires (C8) : ceux proposés, par ordre de préférence. */
  slotLabels?: string[];
};

/**
 * Confirmation envoyée au client à la soumission d'une demande publique
 * (statut PENDING, pas encore un rendez-vous confirmé) — voir
 * submitPublicBookingAction (src/lib/appointments-actions.ts). Best-effort :
 * un échec d'envoi n'annule jamais la demande déjà enregistrée en base.
 */
export function bookingRequestClientTemplate(params: BookingRequestClientParams): EmailContent {
  const { clientFirstName, animalName, serviceName, dateLabel, time, modeLabel, locationLabel, professionalFirstName, professionalCompany, professionalPhone, totalPrice, reference } = params;
  const contact = contactLine(professionalFirstName, professionalPhone);
  const slots = params.slotLabels && params.slotLabels.length > 1 ? params.slotLabels : null;
  const slotsText = slots ? slots.map((label, index) => `${index + 1}. ${label}`).join("\n") : "";
  const slotsNotice = slots ? `Votre demande porte sur ${slots.length} horaires. Vous recevrez un email dès que ${professionalFirstName} en aura retenu un.` : "";
  const theme = params.identity?.theme ?? PLATFORM_THEME;
  return {
    subject: `Demande de rendez-vous envoyée à ${professionalCompany}`,
    text: [
      `Bonjour ${clientFirstName},`,
      "",
      `Votre demande de rendez-vous pour ${animalName} a bien été envoyée à ${professionalFirstName} (${professionalCompany}). Elle est en attente de validation : vous recevrez un email dès qu'elle sera confirmée.`,
      "",
      ...(slots ? [slotsNotice, "", "Horaires proposés, par ordre de préférence :", slotsText, ""] : []),
      `Prestation : ${serviceName}`,
      ...(slots ? [] : [`Date : ${dateLabel} à ${timeLabel(time)}`]),
      `Mode : ${modeValue(modeLabel, locationLabel)}`,
      `Tarif estimé : ${totalPrice} €`,
      `Référence : ${reference}`,
      "",
      contact.text,
    ].join("\n"),
    html: layout({
      preheader: `Demande pour ${animalName} le ${inSentence(dateLabel)} à ${timeLabel(time)}, en attente de validation.`,
      title: "Demande de rendez-vous envoyée",
      status: { tone: "pending", label: "En attente de réponse" },
      identity: params.identity,
      body: [
        paragraph(`Bonjour ${escapeHtml(clientFirstName)},`),
        paragraph(`Votre demande de rendez-vous pour <strong>${escapeHtml(animalName)}</strong> a bien été envoyée à ${escapeHtml(professionalFirstName)} (${escapeHtml(professionalCompany)}). Elle est <strong>en attente de validation</strong> : vous recevrez un email dès qu'elle sera confirmée.`),
        slots ? paragraph(escapeHtml(slotsNotice)) : "",
        slots ? choicesList(theme, slots) : dateCard(theme, { dateLabel, time, lines: [serviceName] }),
        detailsTable(theme, [
          ["Prestation", slots ? serviceName : ""],
          ["Lieu", modeValue(modeLabel, locationLabel)],
          ["Tarif estimé", `${totalPrice} €`],
          ["Référence", reference],
        ]),
        progressSteps(theme, [
          { label: "Vous avez envoyé votre demande", state: "done" },
          { label: `${professionalFirstName} vous répond par e-mail`, state: "current" },
          { label: "Votre rendez-vous est confirmé", state: "next" },
        ]),
        paragraph(contact.html),
      ].join(""),
      footer: professionalFooter(professionalCompany, professionalPhone),
    }),
  };
}

export type BookingRequestProfessionalParams = {
  professionalFirstName: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  animalName: string;
  animalSpecies: string;
  serviceName: string;
  dateLabel: string;
  time: string;
  modeLabel: string;
  locationLabel: string;
  notes: string;
  /** Demande à plusieurs horaires (C8) : ceux proposés, par ordre de préférence. */
  slotLabels?: string[];
};

/** Notification envoyée au praticien à chaque nouvelle demande publique. */
export function bookingRequestProfessionalTemplate(params: BookingRequestProfessionalParams): EmailContent {
  const { professionalFirstName, clientName, clientPhone, clientEmail, animalName, animalSpecies, serviceName, dateLabel, time, modeLabel, locationLabel, notes } = params;
  const dashboardUrl = `${appUrl()}/dashboard`;
  // Demande à plusieurs horaires (C8) : le choix revient au professionnel.
  const slots = params.slotLabels && params.slotLabels.length > 1 ? params.slotLabels : null;
  const slotRows: Array<[string, string]> = slots ? slots.map((label, index) => [`${index + 1}${index === 0 ? "er" : "e"} choix`, label]) : [["Date", `${dateLabel} à ${timeLabel(time)}`]];
  const animalValue = animalSpecies ? `${animalName} (${animalSpecies})` : animalName;
  return {
    subject: `Nouvelle demande de rendez-vous de ${clientName} pour ${animalName}`,
    text: [
      `Bonjour ${professionalFirstName},`,
      "",
      `Une nouvelle demande de rendez-vous vient d'être envoyée depuis votre page de réservation.`,
      "",
      `Client·e : ${clientName}`,
      clientPhone ? `Téléphone : ${clientPhone}` : "",
      clientEmail ? `Email : ${clientEmail}` : "",
      `Animal : ${animalValue}`,
      `Prestation : ${serviceName}`,
      ...slotRows.map(([label, value]) => `${slots ? `${label} : ` : "Date : "}${value}`),
      `Mode : ${modeValue(modeLabel, locationLabel)}`,
      notes ? `Motif : ${notes}` : "",
      "",
      slots ? `Le client propose ${slots.length} horaires : retenez celui qui vous convient depuis votre tableau de bord (${dashboardUrl}). Ils restent réservés jusque-là.` : `Confirmez ou refusez cette demande depuis votre tableau de bord : ${dashboardUrl}`,
      clientEmail ? "Répondre à cet email écrit directement au client." : "",
    ].filter(Boolean).join("\n"),
    html: layout({
      preheader: `${clientName} demande un rendez-vous le ${inSentence(dateLabel)} à ${timeLabel(time)} pour ${animalName}.`,
      title: "Nouvelle demande de rendez-vous",
      status: { tone: "pending", label: "À confirmer ou refuser" },
      body: [
        paragraph(`Bonjour ${escapeHtml(professionalFirstName)},`),
        paragraph("Une nouvelle demande de rendez-vous vient d'être envoyée depuis votre page de réservation."),
        slots ? choicesList(PLATFORM_THEME, slots) : dateCard(PLATFORM_THEME, { dateLabel, time, lines: [serviceName] }),
        detailsTable(PLATFORM_THEME, [
          ["Client·e", clientName],
          ["Téléphone", clientPhone],
          ["Email", clientEmail],
          ["Animal", animalValue],
          ["Prestation", slots ? serviceName : ""],
          ["Lieu", modeValue(modeLabel, locationLabel)],
          ["Motif", notes],
        ]),
        slots ? paragraph(`Le client propose ${slots.length} horaires, par ordre de préférence : retenez celui qui vous convient. Ils restent réservés jusque-là.`) : "",
        button(PLATFORM_THEME, dashboardUrl, "Voir la demande"),
        clientEmail ? mutedParagraph("Répondre à cet email écrit directement au client.") : "",
      ].join(""),
      footer: platformFooter(!clientEmail),
    }),
  };
}

/**
 * Rappel de suivi envoyé à un client — le corps du message est
 * intégralement rédigé par le praticien (ReminderModal, éditable avant
 * envoi) : ce gabarit ne fait qu'y appliquer la mise en page commune, pas de
 * contenu généré ici. Les liens du message restent cliquables.
 */
/** Temps écoulé, en mois puis en années pleines : « 6 mois », « 1 an », « 18 mois ». Moins d'un mois : vide. */
export function elapsedLabel(from: Date, to: Date): string {
  let months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  if (to.getDate() < from.getDate()) months -= 1;
  if (months < 1) return "";
  if (months % 12 === 0) return months === 12 ? "1 an" : `${months / 12} ans`;
  return `${months} mois`;
}

/**
 * Objet et titre d'une relance (décision de Loïc, 16 décembre 2026 : plus
 * professionnel que « Un petit rappel ») : « Rappel : prévoir un rendez-vous
 * de suivi, 6 mois depuis la dernière séance de Filou ». Pas de tiret long
 * dans les objets (décision de Loïc, même jour).
 */
function followUpHeading(professionalCompany: string, followUp?: { animalName: string; lastSession: Date; now?: Date }): { subject: string; title: string } {
  const animal = followUp?.animalName.trim();
  if (!followUp || !animal) return { subject: `Rappel : prévoir un rendez-vous de suivi avec ${professionalCompany}`, title: "Prévoir un rendez-vous de suivi" };
  const elapsed = elapsedLabel(followUp.lastSession, followUp.now ?? new Date());
  return {
    subject: elapsed
      ? `Rappel : prévoir un rendez-vous de suivi, ${elapsed} depuis la dernière séance de ${animal}`
      : `Rappel : prévoir un rendez-vous de suivi pour ${animal}`,
    title: `Prévoir un rendez-vous de suivi pour ${animal}`,
  };
}

export function reminderEmailTemplate(params: {
  identity?: EmailIdentity;
  professionalCompany: string;
  message: string;
  /** L'animal et sa dernière séance, pour l'objet ; absent : objet sans animal. */
  followUp?: { animalName: string; lastSession: Date; now?: Date };
}): EmailContent {
  const { professionalCompany, message } = params;
  const heading = followUpHeading(professionalCompany, params.followUp);
  const theme = params.identity?.theme ?? PLATFORM_THEME;
  const messageHtml = escapeHtml(message)
    .replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}" style="color:${theme.primary};word-break:break-all;">${url}</a>`)
    .replace(/\n/g, "<br>");
  return {
    subject: heading.subject,
    text: `${message}\n\n${OPT_OUT_TEXT}`,
    html: layout({
      preheader: message.replace(/\s+/g, " ").slice(0, 120),
      title: heading.title,
      identity: params.identity,
      body: paragraph(messageHtml),
      footer: professionalFooter(professionalCompany, "", true),
    }),
  };
}

/**
 * Les quatre gabarits ci-dessous couvrent le suivi d'un rendez-vous après
 * la demande initiale (AUDIT-PRODUIT-2026-08-30.md, finding P0 §3) : avant
 * ce chantier, updateAppointmentStatusAction/saveAppointmentAction ne
 * prévenaient jamais le client d'une confirmation, d'un refus, d'une
 * annulation ou d'un déplacement. Même mise en page et même récapitulatif
 * que bookingRequestClientTemplate, pour rester cohérents avec le premier
 * email que le client a déjà reçu.
 */
export type AppointmentEmailParams = {
  /** Photo et couleurs du professionnel ; absent : présentation 1002 Pattes. */
  identity?: EmailIdentity;
  clientFirstName: string;
  animalName: string;
  /** Plusieurs animaux vus à la suite (visite, chantier C6) : « ont rendez-vous ». */
  animalCount?: number;
  serviceName: string;
  dateLabel: string;
  time: string;
  modeLabel: string;
  locationLabel: string;
  professionalFirstName: string;
  professionalCompany: string;
  professionalPhone: string;
  bookingUrl: string;
  /** Mot du professionnel ajouté à un rappel (Paramètres, Rappels). */
  personalMessage?: string;
};

export function appointmentConfirmedClientTemplate(params: AppointmentEmailParams): EmailContent {
  const { clientFirstName, animalName, serviceName, dateLabel, time, modeLabel, locationLabel, professionalFirstName, professionalCompany, professionalPhone } = params;
  const contact = contactLine(professionalFirstName, professionalPhone);
  const theme = params.identity?.theme ?? PLATFORM_THEME;
  return {
    subject: `Rendez-vous confirmé le ${inSentence(dateLabel)} à ${timeLabel(time)}`,
    text: [
      `Bonjour ${clientFirstName},`,
      "",
      `Votre rendez-vous pour ${animalName} avec ${professionalFirstName} (${professionalCompany}) est confirmé.`,
      "",
      `Prestation : ${serviceName}`,
      `Date : ${dateLabel} à ${timeLabel(time)}`,
      `Mode : ${modeValue(modeLabel, locationLabel)}`,
      "",
      "Vous trouverez l’événement en pièce jointe pour l’ajouter à votre calendrier.",
      contact.text,
    ].join("\n"),
    html: layout({
      preheader: `C'est confirmé : ${animalName}, le ${inSentence(dateLabel)} à ${timeLabel(time)}.`,
      title: "Votre rendez-vous est confirmé",
      status: { tone: "success", label: "Confirmé" },
      identity: params.identity,
      body: [
        paragraph(`Bonjour ${escapeHtml(clientFirstName)},`),
        paragraph(`Bonne nouvelle : votre rendez-vous pour <strong>${escapeHtml(animalName)}</strong> avec ${escapeHtml(professionalFirstName)} (${escapeHtml(professionalCompany)}) est <strong>confirmé</strong>.`),
        dateCard(theme, { dateLabel, time, lines: [serviceName, placeLine(modeLabel, locationLabel)] }),
        placeButton(theme, modeLabel, locationLabel),
        paragraph("L’événement est en pièce jointe : ouvrez-le pour l’ajouter à votre calendrier."),
        paragraph(contact.html),
        callButton(theme, professionalFirstName, professionalPhone),
      ].join(""),
      footer: professionalFooter(professionalCompany, professionalPhone),
    }),
  };
}

/**
 * Rappel envoyé au client avant son rendez-vous (24 ou 48 heures avant,
 * selon Paramètres › Rappels). Même présentation que la confirmation, avec
 * de quoi prévenir si l'on ne peut pas venir.
 */
export function appointmentReminderClientTemplate(params: AppointmentEmailParams): EmailContent {
  const { clientFirstName, animalName, serviceName, dateLabel, time, modeLabel, locationLabel, professionalFirstName, professionalCompany, professionalPhone } = params;
  const verb = (params.animalCount ?? 1) > 1 ? "ont" : "a";
  const contact = contactLine(professionalFirstName, professionalPhone);
  const theme = params.identity?.theme ?? PLATFORM_THEME;
  return {
    subject: `Rappel : rendez-vous le ${inSentence(dateLabel)} à ${timeLabel(time)}`,
    text: [
      `Bonjour ${clientFirstName},`,
      "",
      `Petit rappel : ${animalName} ${verb} rendez-vous avec ${professionalFirstName} (${professionalCompany}).`,
      "",
      `${verb === "ont" ? "Prestations" : "Prestation"} : ${serviceName}`,
      `Date : ${dateLabel} à ${timeLabel(time)}`,
      `Mode : ${modeValue(modeLabel, locationLabel)}`,
      "",
      ...(params.personalMessage?.trim() ? [params.personalMessage.trim(), ""] : []),
      "En cas d’empêchement, merci de prévenir au plus tôt pour libérer le créneau.",
      contact.text,
      "",
      OPT_OUT_TEXT,
    ].join("\n"),
    html: layout({
      preheader: `Rappel : ${animalName}, le ${inSentence(dateLabel)} à ${timeLabel(time)}.`,
      title: "Votre rendez-vous approche",
      status: { tone: "info", label: "Rappel" },
      identity: params.identity,
      body: [
        paragraph(`Bonjour ${escapeHtml(clientFirstName)},`),
        paragraph(`Petit rappel : <strong>${escapeHtml(animalName)}</strong> ${verb} rendez-vous avec ${escapeHtml(professionalFirstName)} (${escapeHtml(professionalCompany)}).`),
        dateCard(theme, { dateLabel, time, lines: [serviceName, placeLine(modeLabel, locationLabel)] }),
        placeButton(theme, modeLabel, locationLabel),
        params.personalMessage?.trim() ? paragraph(escapeHtml(params.personalMessage.trim()).replace(/\n/g, "<br>")) : "",
        paragraph("En cas d’empêchement, merci de prévenir au plus tôt pour libérer le créneau."),
        paragraph(contact.html),
        callButton(theme, professionalFirstName, professionalPhone),
      ].join(""),
      footer: professionalFooter(professionalCompany, professionalPhone, true),
    }),
  };
}

export function appointmentDeclinedClientTemplate(params: AppointmentEmailParams): EmailContent {
  const { clientFirstName, animalName, dateLabel, time, professionalFirstName, professionalCompany, professionalPhone, bookingUrl } = params;
  const contact = contactLine(professionalFirstName, professionalPhone);
  const theme = params.identity?.theme ?? PLATFORM_THEME;
  return {
    subject: `Votre demande de rendez-vous du ${inSentence(dateLabel)} n’a pas pu être acceptée`,
    text: [
      `Bonjour ${clientFirstName},`,
      "",
      `${professionalFirstName} (${professionalCompany}) ne peut malheureusement pas donner suite à votre demande de rendez-vous du ${inSentence(dateLabel)} à ${timeLabel(time)} pour ${animalName}.`,
      "",
      `Vous pouvez choisir un autre horaire directement ici : ${bookingUrl}`,
      contact.text,
    ].join("\n"),
    html: layout({
      preheader: `Le créneau du ${inSentence(dateLabel)} à ${timeLabel(time)} n'est pas disponible : choisissez un autre horaire.`,
      title: "Demande non acceptée",
      identity: params.identity,
      body: [
        paragraph(`Bonjour ${escapeHtml(clientFirstName)},`),
        paragraph(`${escapeHtml(professionalFirstName)} (${escapeHtml(professionalCompany)}) ne peut malheureusement pas donner suite à votre demande de rendez-vous du <strong>${escapeHtml(inSentence(dateLabel))} à ${escapeHtml(timeLabel(time))}</strong> pour <strong>${escapeHtml(animalName)}</strong>.`),
        dateCard(theme, { dateLabel, time, lines: [params.serviceName], crossed: true }),
        paragraph("D'autres créneaux sont peut-être disponibles :"),
        button(theme, bookingUrl, "Choisir un autre horaire"),
        paragraph(contact.html),
      ].join(""),
      footer: professionalFooter(professionalCompany, professionalPhone),
    }),
  };
}

export function appointmentCancelledClientTemplate(params: AppointmentEmailParams): EmailContent {
  const { clientFirstName, animalName, dateLabel, time, professionalFirstName, professionalCompany, professionalPhone, bookingUrl } = params;
  const contact = contactLine(professionalFirstName, professionalPhone);
  const theme = params.identity?.theme ?? PLATFORM_THEME;
  return {
    subject: `Votre rendez-vous du ${inSentence(dateLabel)} a été annulé`,
    text: [
      `Bonjour ${clientFirstName},`,
      "",
      `${professionalFirstName} (${professionalCompany}) a dû annuler le rendez-vous du ${inSentence(dateLabel)} à ${timeLabel(time)} pour ${animalName}. Toutes nos excuses pour la gêne occasionnée.`,
      "",
      `Vous pouvez reprendre un rendez-vous directement ici : ${bookingUrl}`,
      contact.text,
    ].join("\n"),
    html: layout({
      preheader: `Le rendez-vous du ${inSentence(dateLabel)} à ${timeLabel(time)} pour ${animalName} est annulé.`,
      title: "Rendez-vous annulé",
      identity: params.identity,
      body: [
        paragraph(`Bonjour ${escapeHtml(clientFirstName)},`),
        paragraph(`${escapeHtml(professionalFirstName)} (${escapeHtml(professionalCompany)}) a dû annuler le rendez-vous du <strong>${escapeHtml(inSentence(dateLabel))} à ${escapeHtml(timeLabel(time))}</strong> pour <strong>${escapeHtml(animalName)}</strong>. Toutes nos excuses pour la gêne occasionnée.`),
        dateCard(theme, { dateLabel, time, lines: [params.serviceName], crossed: true }),
        button(theme, bookingUrl, "Reprendre un rendez-vous"),
        paragraph(contact.html),
      ].join(""),
      footer: professionalFooter(professionalCompany, professionalPhone),
    }),
  };
}

export function appointmentRescheduledClientTemplate(params: AppointmentEmailParams): EmailContent {
  const { clientFirstName, animalName, serviceName, dateLabel, time, modeLabel, locationLabel, professionalFirstName, professionalCompany, professionalPhone } = params;
  const contact = contactLine(professionalFirstName, professionalPhone);
  const theme = params.identity?.theme ?? PLATFORM_THEME;
  return {
    subject: `Votre rendez-vous a été déplacé au ${inSentence(dateLabel)}`,
    text: [
      `Bonjour ${clientFirstName},`,
      "",
      `Le rendez-vous pour ${animalName} avec ${professionalFirstName} (${professionalCompany}) a été déplacé.`,
      "",
      `Nouvelle date : ${dateLabel} à ${timeLabel(time)}`,
      `Prestation : ${serviceName}`,
      `Mode : ${modeValue(modeLabel, locationLabel)}`,
      "",
      "Vous trouverez l’événement mis à jour en pièce jointe.",
      contact.text,
    ].join("\n"),
    html: layout({
      preheader: `Nouvelle date pour ${animalName} : ${dateLabel} à ${timeLabel(time)}.`,
      title: "Rendez-vous déplacé",
      status: { tone: "info", label: "Nouvelle date" },
      identity: params.identity,
      body: [
        paragraph(`Bonjour ${escapeHtml(clientFirstName)},`),
        paragraph(`Le rendez-vous pour <strong>${escapeHtml(animalName)}</strong> avec ${escapeHtml(professionalFirstName)} (${escapeHtml(professionalCompany)}) a été <strong>déplacé</strong>.`),
        dateCard(theme, { dateLabel, time, lines: [serviceName, placeLine(modeLabel, locationLabel)] }),
        placeButton(theme, modeLabel, locationLabel),
        paragraph("L’événement mis à jour est en pièce jointe : ouvrez-le pour mettre à jour votre calendrier."),
        paragraph(contact.html),
        callButton(theme, professionalFirstName, professionalPhone),
      ].join(""),
      footer: professionalFooter(professionalCompany, professionalPhone),
    }),
  };
}

/**
 * Lieu modifié, même jour et même heure (recette du 2026-12-15, QA-03,
 * décision de Loïc) : cabinet ↔ domicile, ou autre adresse. Si la date
 * change aussi, c'est l'e-mail « Rendez-vous déplacé » qui part, et il dit
 * déjà le lieu.
 */
export function appointmentPlaceChangedClientTemplate(params: AppointmentEmailParams): EmailContent {
  const { clientFirstName, animalName, serviceName, dateLabel, time, modeLabel, locationLabel, professionalFirstName, professionalCompany, professionalPhone } = params;
  const contact = contactLine(professionalFirstName, professionalPhone);
  const place = modeValue(modeLabel, locationLabel);
  const theme = params.identity?.theme ?? PLATFORM_THEME;
  return {
    subject: `Votre rendez-vous du ${inSentence(dateLabel)} change de lieu`,
    text: [
      `Bonjour ${clientFirstName},`,
      "",
      `Le rendez-vous pour ${animalName} avec ${professionalFirstName} (${professionalCompany}) a lieu à un autre endroit. La date et l’heure ne changent pas.`,
      "",
      `Date : ${dateLabel} à ${timeLabel(time)}`,
      `Prestation : ${serviceName}`,
      `Nouveau lieu : ${place}`,
      "",
      "Vous trouverez l’événement mis à jour en pièce jointe.",
      contact.text,
    ].join("\n"),
    html: layout({
      preheader: `Nouveau lieu pour ${animalName} : ${placeLine(modeLabel, locationLabel)}.`,
      title: "Lieu du rendez-vous modifié",
      status: { tone: "info", label: "Nouveau lieu" },
      identity: params.identity,
      body: [
        paragraph(`Bonjour ${escapeHtml(clientFirstName)},`),
        paragraph(`Le rendez-vous pour <strong>${escapeHtml(animalName)}</strong> avec ${escapeHtml(professionalFirstName)} (${escapeHtml(professionalCompany)}) a lieu <strong>à un autre endroit</strong>. La date et l’heure ne changent pas.`),
        dateCard(theme, { dateLabel, time, lines: [serviceName, `Nouveau lieu : ${placeLine(modeLabel, locationLabel)}`] }),
        placeButton(theme, modeLabel, locationLabel),
        paragraph("L’événement mis à jour est en pièce jointe : ouvrez-le pour mettre à jour votre calendrier."),
        paragraph(contact.html),
        callButton(theme, professionalFirstName, professionalPhone),
      ].join(""),
      footer: professionalFooter(professionalCompany, professionalPhone),
    }),
  };
}

/** Numéro RNA validé par la plateforme (chantier C4) : l'espace et la page de rendez-vous s'ouvrent. */
export function verificationApprovedTemplate(params: { organizationName: string; slug: string }): EmailContent {
  const dashboardUrl = `${appUrl()}/dashboard`;
  const pageUrl = `${appUrl()}/reserver/${params.slug}`;
  return {
    subject: "Votre numéro RNA est vérifié : votre espace 1002 Pattes est ouvert",
    text: `Bonjour,

Votre numéro RNA a été vérifié. L'espace « ${params.organizationName} » est ouvert, et votre page de rendez-vous est en ligne : ${pageUrl}

Votre tableau de bord : ${dashboardUrl}`,
    html: layout({
      preheader: "Votre numéro RNA est vérifié : votre espace et votre page de rendez-vous sont ouverts.",
      title: "Votre espace est ouvert",
      status: { tone: "success", label: "Numéro vérifié" },
      body: [
        paragraph("Bonjour,"),
        paragraph(`Votre numéro RNA a été vérifié. L’espace <strong>${escapeHtml(params.organizationName)}</strong> est ouvert, et votre page de rendez-vous est en ligne :`),
        paragraph(`<a href="${escapeHtml(pageUrl)}" style="color:${PLATFORM_THEME.primary};word-break:break-all;">${escapeHtml(pageUrl)}</a>`),
        button(PLATFORM_THEME, dashboardUrl, "Découvrir mon tableau de bord"),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}

/** Numéro RNA refusé : le motif, et où le corriger. */
export function verificationRejectedTemplate(params: { organizationName: string; reason: string }): EmailContent {
  const verificationUrl = `${appUrl()}/dashboard/verification`;
  return {
    subject: "Votre numéro RNA n’a pas pu être validé",
    text: `Bonjour,

Le numéro RNA de l'espace « ${params.organizationName} » n'a pas pu être validé.

Motif : ${params.reason}

Vous pouvez corriger votre numéro et demander une nouvelle vérification : ${verificationUrl}`,
    html: layout({
      preheader: "Votre numéro RNA n’a pas pu être validé : corrigez-le et demandez une nouvelle vérification.",
      title: "Numéro RNA non validé",
      status: { tone: "stopped", label: "À corriger" },
      body: [
        paragraph("Bonjour,"),
        paragraph(`Le numéro RNA de l’espace <strong>${escapeHtml(params.organizationName)}</strong> n’a pas pu être validé.`),
        detailsTable(PLATFORM_THEME, [["Motif", params.reason]]),
        paragraph("Vous pouvez corriger votre numéro et demander une nouvelle vérification."),
        button(PLATFORM_THEME, verificationUrl, "Corriger mon numéro"),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}

/** Nouvelle demande de vérification, pour la super-administration. */
export function verificationRequestedTemplate(params: { organizationName: string; profession: string; registrationNumber: string }): EmailContent {
  const platformUrl = `${appUrl()}/plateforme`;
  return {
    subject: `Numéro RNA à vérifier : ${params.organizationName}`,
    text: `Un espace attend la vérification de son numéro RNA.

Espace : ${params.organizationName}
Métier : ${params.profession}
Numéro RNA : ${params.registrationNumber}

À vérifier sur la plateforme : ${platformUrl}`,
    html: layout({
      preheader: `${params.organizationName} attend la vérification de son numéro RNA.`,
      title: "Numéro RNA à vérifier",
      body: [
        paragraph("Un espace attend la vérification de son numéro RNA."),
        detailsTable(PLATFORM_THEME, [["Espace", params.organizationName], ["Métier", params.profession], ["Numéro RNA", params.registrationNumber]]),
        button(PLATFORM_THEME, platformUrl, "Ouvrir la plateforme"),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}

/** Demande à plusieurs horaires expirée sans réponse (chantier C8) : le client peut en refaire une. */
export function requestExpiredClientTemplate(params: { identity?: EmailIdentity; clientFirstName: string; animalName: string; professionalFirstName: string; professionalCompany: string; professionalPhone: string; bookingUrl: string }): EmailContent {
  const { clientFirstName, animalName, professionalFirstName, professionalCompany, professionalPhone, bookingUrl } = params;
  const contact = contactLine(professionalFirstName, professionalPhone);
  const theme = params.identity?.theme ?? PLATFORM_THEME;
  return {
    subject: `Votre demande de rendez-vous auprès de ${professionalCompany} a expiré`,
    text: [
      `Bonjour ${clientFirstName},`,
      "",
      `Aucun des horaires proposés pour ${animalName} n'a pu être confirmé à temps par ${professionalFirstName} (${professionalCompany}). Ils ne sont plus réservés pour vous.`,
      "",
      `Vous pouvez faire une nouvelle demande : ${bookingUrl}`,
      "",
      contact.text,
    ].join("\n"),
    html: layout({
      preheader: "Aucun des horaires proposés n'a pu être confirmé à temps : vous pouvez faire une nouvelle demande.",
      title: "Demande expirée",
      identity: params.identity,
      body: [
        paragraph(`Bonjour ${escapeHtml(clientFirstName)},`),
        paragraph(`Aucun des horaires proposés pour <strong>${escapeHtml(animalName)}</strong> n’a pu être confirmé à temps par ${escapeHtml(professionalFirstName)} (${escapeHtml(professionalCompany)}). Ils ne sont plus réservés pour vous.`),
        button(theme, bookingUrl, "Faire une nouvelle demande"),
        paragraph(contact.html),
      ].join(""),
      footer: professionalFooter(professionalCompany, professionalPhone),
    }),
  };
}

/** La même expiration, annoncée au professionnel : ses créneaux sont de nouveau libres. */
export function requestExpiredProfessionalTemplate(params: { professionalFirstName: string; clientName: string; animalName: string; slotLabels: string[] }): EmailContent {
  const { professionalFirstName, clientName, animalName, slotLabels } = params;
  const dashboardUrl = `${appUrl()}/dashboard/agenda`;
  return {
    subject: `Demande expirée : ${clientName} (${animalName})`,
    text: [
      `Bonjour ${professionalFirstName},`,
      "",
      `La demande de ${clientName} pour ${animalName} proposait ${slotLabels.length} horaires et n'a pas reçu de réponse à temps. Elle est annulée, et ces créneaux sont de nouveau libres :`,
      ...slotLabels.map((label) => `- ${label}`),
      "",
      "Le client en a été prévenu et peut refaire une demande.",
      "",
      `Votre agenda : ${dashboardUrl}`,
    ].join("\n"),
    html: layout({
      preheader: `La demande de ${clientName} a expiré : ses créneaux sont de nouveau libres.`,
      title: "Demande expirée",
      body: [
        paragraph(`Bonjour ${escapeHtml(professionalFirstName)},`),
        paragraph(`La demande de <strong>${escapeHtml(clientName)}</strong> pour ${escapeHtml(animalName)} proposait ${slotLabels.length} horaires et n’a pas reçu de réponse à temps. Elle est annulée, et ces créneaux sont de nouveau libres.`),
        choicesList(PLATFORM_THEME, slotLabels),
        mutedParagraph("Le client en a été prévenu et peut refaire une demande."),
        button(PLATFORM_THEME, dashboardUrl, "Voir mon agenda"),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}

export type DailyDigestVisit = {
  start: string;
  end: string;
  clientName: string;
  clientPhone: string;
  /** « Rex (chien), Mina (chat) » */
  animals: string;
  services: string;
  modeLabel: string;
  place: string;
};

/**
 * Récap du lendemain, envoyé le soir au professionnel (2026-12) : ses
 * séances confirmées, dans l'ordre, avec le lieu de chacune, pour ne rien
 * oublier en partant le matin.
 */
export function dailyDigestProfessionalTemplate(params: { professionalFirstName: string; dateLabel: string; dateId: string; visits: DailyDigestVisit[]; pendingCount: number }): EmailContent {
  const { professionalFirstName, dateLabel, dateId, visits, pendingCount } = params;
  const agendaUrl = `${appUrl()}/dashboard/agenda?date=${dateId}`;
  const count = `${visits.length} séance${visits.length > 1 ? "s" : ""}`;
  const lowerDate = dateLabel.charAt(0).toLocaleLowerCase("fr-FR") + dateLabel.slice(1);
  const pendingLine = pendingCount > 0
    ? `${pendingCount} demande${pendingCount > 1 ? "s" : ""} en attente pour ce jour, à traiter dans votre agenda.`
    : "";
  const theme = PLATFORM_THEME;

  const visitBlocks = visits.map((visit, index) => {
    const lines = [
      `<div style="font-size:16px;line-height:1.4;font-weight:700;color:${theme.ink};">${escapeHtml(timeLabel(visit.start))} à ${escapeHtml(timeLabel(visit.end))} · ${escapeHtml(visit.clientName)}</div>`,
      `<div style="margin-top:3px;font-size:15px;line-height:1.45;">${escapeHtml(visit.animals)} · ${escapeHtml(visit.services)}</div>`,
      `<div style="margin-top:3px;font-size:15px;line-height:1.45;">${escapeHtml(visit.modeLabel)} : ${visit.place ? `<a href="${escapeHtml(directionsUrl(visit.place))}" style="color:${theme.primary};">${escapeHtml(visit.place)}</a>` : "adresse non renseignée"}</div>`,
      visit.clientPhone ? `<div style="margin-top:3px;font-size:14px;line-height:1.45;">Téléphone : <a href="tel:${escapeHtml(visit.clientPhone.replace(/\s+/g, ""))}" style="color:${theme.primary};">${escapeHtml(visit.clientPhone)}</a></div>` : "",
    ].join("");
    return `<tr><td style="padding:12px 16px;${index === 0 ? "" : `border-top:1px solid ${theme.line};`}font-family:Inter,Arial,sans-serif;">${lines}</td></tr>`;
  }).join("");

  return {
    subject: `Votre journée de demain : ${count}, ${lowerDate}`,
    text: [
      `Bonjour ${professionalFirstName},`,
      "",
      `Voici vos rendez-vous confirmés pour ${lowerDate} (${count}) :`,
      "",
      ...visits.flatMap((visit) => [
        `${timeLabel(visit.start)} à ${timeLabel(visit.end)} : ${visit.clientName}`,
        `  ${visit.animals} · ${visit.services}`,
        `  ${visit.modeLabel} : ${visit.place || "adresse non renseignée"}`,
        ...(visit.clientPhone ? [`  Téléphone : ${visit.clientPhone}`] : []),
        "",
      ]),
      ...(pendingLine ? [pendingLine, ""] : []),
      `Votre agenda : ${agendaUrl}`,
    ].join("\n"),
    html: layout({
      preheader: `${count} demain, la première à ${timeLabel(visits[0]?.start ?? "")}.`,
      title: `Demain : ${count}`,
      body: [
        paragraph(`Bonjour ${escapeHtml(professionalFirstName)},`),
        paragraph(`Voici vos rendez-vous confirmés pour <strong>${escapeHtml(lowerDate)}</strong>.`),
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:separate;border-spacing:0;width:100%;margin:4px 0 18px;background:${theme.tint};border-radius:14px;overflow:hidden;">${visitBlocks}</table>`,
        pendingLine ? mutedParagraph(escapeHtml(pendingLine)) : "",
        button(theme, agendaUrl, "Ouvrir mon agenda"),
        mutedParagraph("Vous recevez ce récapitulatif la veille de chaque journée où des séances sont prévues. Vous pouvez le désactiver ou changer son heure dans Paramètres, Rappels."),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}

/**
 * Rappel d'un rendez-vous adressé au professionnel lui-même (rappels
 * multiples, 2026-12) : qui, quoi, où, et un mot qu'il s'est laissé.
 */
export function appointmentReminderProfessionalTemplate(params: { professionalFirstName: string; delayLabel: string; dateLabel: string; dateId: string; time: string; clientName: string; clientPhone: string; animalName: string; serviceName: string; modeLabel: string; place: string; personalMessage?: string }): EmailContent {
  const { professionalFirstName, delayLabel, dateLabel, dateId, time, clientName, clientPhone, animalName, serviceName, modeLabel, place } = params;
  const agendaUrl = `${appUrl()}/dashboard/agenda?date=${dateId}`;
  const note = params.personalMessage?.trim() ?? "";
  const theme = PLATFORM_THEME;
  return {
    subject: `Rappel : ${clientName} (${animalName}), le ${inSentence(dateLabel)} à ${timeLabel(time)}`,
    text: [
      `Bonjour ${professionalFirstName},`,
      "",
      `Rendez-vous ${delayLabel.toLocaleLowerCase("fr-FR")} :`,
      `${dateLabel} à ${timeLabel(time)}`,
      `Client : ${clientName}${clientPhone ? ` (${clientPhone})` : ""}`,
      `Animal : ${animalName}`,
      `Prestation : ${serviceName}`,
      `${modeLabel} : ${place || "adresse non renseignée"}`,
      ...(note ? ["", note] : []),
      "",
      `Votre agenda : ${agendaUrl}`,
    ].join("\n"),
    html: layout({
      preheader: `${clientName} (${animalName}), le ${inSentence(dateLabel)} à ${timeLabel(time)}.`,
      title: "Rappel de rendez-vous",
      status: { tone: "info", label: "Rappel" },
      body: [
        paragraph(`Bonjour ${escapeHtml(professionalFirstName)},`),
        dateCard(theme, { dateLabel, time, lines: [`${clientName} · ${animalName}`, serviceName] }),
        detailsTable(theme, [["Téléphone", clientPhone], [modeLabel, place || "adresse non renseignée"]]),
        note ? paragraph(escapeHtml(note).replace(/\n/g, "<br>")) : "",
        button(theme, agendaUrl, "Ouvrir mon agenda"),
      ].join(""),
      footer: platformFooter(),
    }),
  };
}
