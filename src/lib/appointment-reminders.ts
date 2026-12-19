import type { AppointmentReminderRule, ReminderRecipient, ReminderSettings } from "@/data/settings";

/** Délais proposés, du plus proche au plus lointain. */
export const REMINDER_DELAY_OPTIONS: Array<{ hours: number; label: string }> = [
  { hours: 2, label: "2 heures avant" },
  { hours: 4, label: "4 heures avant" },
  { hours: 12, label: "12 heures avant" },
  { hours: 24, label: "La veille (24 h avant)" },
  { hours: 48, label: "2 jours avant" },
  { hours: 72, label: "3 jours avant" },
  { hours: 168, label: "1 semaine avant" },
];

export const REMINDER_RECIPIENT_LABELS: Record<ReminderRecipient, string> = {
  client: "Au client",
  professional: "À moi (le professionnel)",
};

export const MAX_REMINDER_RULES = 5;
export const MAX_REMINDER_MESSAGE_LENGTH = 600;
/** Identifiant du rappel d'avant la refonte : il garde son suivi d'envoi sur le rendez-vous. */
export const LEGACY_RULE_ID = "legacy";

/** Délai le plus long qu'on peut régler : 30 jours avant. */
export const MAX_REMINDER_HOURS = 30 * 24;

export function delayLabel(hours: number): string {
  const known = REMINDER_DELAY_OPTIONS.find((option) => option.hours === hours)?.label;
  if (known) return known;
  if (hours % 24 === 0) return `${hours / 24} jour${hours / 24 > 1 ? "s" : ""} avant`;
  return `${hours} heure${hours > 1 ? "s" : ""} avant`;
}

/**
 * Les rappels réglés du cabinet. Avant les rappels multiples (2026-12), il
 * n'y en avait qu'un, décrit par appointmentReminderEnabled et
 * appointmentReminderDelay : il devient la règle « legacy », adressée au
 * client, sans rien changer pour qui n'a pas touché à ses réglages.
 */
export function reminderRulesOf(settings: ReminderSettings): AppointmentReminderRule[] {
  if (Array.isArray(settings.appointmentReminderRules)) return settings.appointmentReminderRules;
  if (!settings.appointmentReminderEnabled) return [];
  return [{ id: LEGACY_RULE_ID, hoursBefore: settings.appointmentReminderDelay === "48 heures avant" ? 48 : 24, recipient: "client", message: "" }];
}

/** Relecture côté serveur des règles reçues du formulaire. */
export function sanitizeReminderRules(input: unknown): AppointmentReminderRule[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const rules: AppointmentReminderRule[] = [];
  for (const raw of input) {
    if (rules.length >= MAX_REMINDER_RULES) break;
    if (!raw || typeof raw !== "object") continue;
    const candidate = raw as Partial<AppointmentReminderRule>;
    const id = typeof candidate.id === "string" ? candidate.id.trim().slice(0, 40) : "";
    const hoursBefore = Number(candidate.hoursBefore);
    const recipient = candidate.recipient === "professional" ? "professional" : candidate.recipient === "client" ? "client" : null;
    if (!/^[\w-]+$/.test(id) || seen.has(id) || !Number.isInteger(hoursBefore) || hoursBefore < 1 || hoursBefore > MAX_REMINDER_HOURS || !recipient) continue;
    seen.add(id);
    const message = typeof candidate.message === "string" ? candidate.message.trim().slice(0, MAX_REMINDER_MESSAGE_LENGTH) : "";
    rules.push({ id, hoursBefore, recipient, message });
  }
  return rules;
}

/**
 * Parmi les règles d'un même destinataire qui s'appliquent déjà (le
 * rendez-vous est dans leur délai), seule la plus proche part : un
 * rendez-vous pris la veille ne reçoit pas d'un coup le rappel « 2 jours
 * avant » et celui « la veille ».
 */
export function dueRules(rules: AppointmentReminderRule[], hoursUntilStart: number): AppointmentReminderRule[] {
  if (hoursUntilStart <= 0) return [];
  const due: AppointmentReminderRule[] = [];
  for (const recipient of ["client", "professional"] as const) {
    const applicable = rules.filter((rule) => rule.recipient === recipient && hoursUntilStart <= rule.hoursBefore);
    if (applicable.length === 0) continue;
    due.push(applicable.reduce((closest, rule) => (rule.hoursBefore < closest.hoursBefore ? rule : closest)));
  }
  return due;
}

/**
 * Phrase décrivant les rappels qui seront réellement envoyés avant un rendez-vous.
 *
 * Le formulaire de rendez-vous affiche cette phrase plutôt que des cases à
 * cocher : les rappels automatiques sont un réglage du cabinet, pas une
 * option par rendez-vous.
 */
export function describeReminderSetting(settings: ReminderSettings): string {
  const clientRules = reminderRulesOf(settings).filter((rule) => rule.recipient === "client");
  if (clientRules.length === 0) return "Aucun rappel automatique n’est envoyé au client avant les rendez-vous.";
  const labels = [...clientRules].sort((a, b) => b.hoursBefore - a.hoursBefore).map((rule) => delayLabel(rule.hoursBefore).replace(/ \(24 h avant\)$/, "").toLocaleLowerCase("fr-FR"));
  const list = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} et ${labels[labels.length - 1]}`;
  return `${clientRules.length === 1 ? "Un rappel" : `${clientRules.length} rappels`} par e-mail ${clientRules.length === 1 ? "est envoyé" : "sont envoyés"} automatiquement au client : ${list}.`;
}
