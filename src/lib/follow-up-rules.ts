import type { FollowUpRule, ReminderSettings } from "@/data/settings";

/** Délais proposés, en mois après la séance. */
export const FOLLOW_UP_MONTH_OPTIONS = [1, 2, 3, 4, 6, 9, 12, 18, 24] as const;
export const MAX_FOLLOW_UP_RULES = 3;
export const MAX_FOLLOW_UP_MESSAGE_LENGTH = 2000;
export const LEGACY_FOLLOW_UP_ID = "legacy";

export function monthsLabel(months: number): string {
  return `${months} mois après la séance`;
}

const LEGACY_MONTHS: Record<ReminderSettings["defaultDelay"], number | null> = { "3 mois": 3, "6 mois": 6, "12 mois": 12, Aucun: null };

/**
 * Les relances réglées. Avant 2026-12, une seule : defaultDelay et
 * messageTemplate. Elle devient la première, sans rien changer d'autre.
 */
export function followUpRulesOf(settings: ReminderSettings): FollowUpRule[] {
  if (Array.isArray(settings.followUpRules)) return settings.followUpRules;
  return [{ id: LEGACY_FOLLOW_UP_ID, monthsAfter: LEGACY_MONTHS[settings.defaultDelay] ?? 6, message: settings.messageTemplate }];
}

/** Relecture côté serveur : délais connus, messages bornés, au plus trois, triés. */
export function sanitizeFollowUpRules(input: unknown): FollowUpRule[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const rules: FollowUpRule[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const rule = raw as Partial<FollowUpRule>;
    const id = typeof rule.id === "string" && /^[\w-]{1,40}$/.test(rule.id) ? rule.id : null;
    const months = Number(rule.monthsAfter);
    if (!id || seen.has(id) || !(FOLLOW_UP_MONTH_OPTIONS as readonly number[]).includes(months)) continue;
    seen.add(id);
    rules.push({ id, monthsAfter: months, message: typeof rule.message === "string" ? rule.message.slice(0, MAX_FOLLOW_UP_MESSAGE_LENGTH) : "" });
    if (rules.length >= MAX_FOLLOW_UP_RULES) break;
  }
  return rules.sort((first, second) => first.monthsAfter - second.monthsAfter);
}

/**
 * Les échéances d'une séance : la première suit le délai conseillé de la
 * prestation quand elle en a un, les suivantes gardent leur délai s'il vient
 * après. Une prestation sans relance (« Aucun ») n'en programme aucune.
 */
export function followUpMonthsFor(rules: FollowUpRule[], serviceMonths: number | null | undefined): number[] {
  if (serviceMonths === null) return [];
  const months = rules.map((rule) => rule.monthsAfter).sort((first, second) => first - second);
  if (months.length === 0) return serviceMonths ? [serviceMonths] : [];
  if (serviceMonths) months[0] = serviceMonths;
  return months.filter((value, index) => index === 0 || value > months[index - 1]);
}

/** Le message de la relance dont le délai est le plus proche de l'écart réel. */
export function followUpMessageFor(rules: FollowUpRule[], monthsElapsed: number, fallback: string): string {
  const withText = rules.filter((rule) => rule.message.trim());
  if (withText.length === 0) return fallback;
  return withText.reduce((best, rule) => (Math.abs(rule.monthsAfter - monthsElapsed) < Math.abs(best.monthsAfter - monthsElapsed) ? rule : best)).message;
}

/** Remplit les repères du modèle ([Prénom], [Animal], [Durée], [Lien de réservation]). */
export function fillFollowUpTemplate(template: string, values: { firstName: string; animalName: string; delay: string; bookingUrl: string }): string {
  return template
    .replaceAll("[Prénom]", values.firstName)
    .replaceAll("[Durée]", values.delay)
    .replaceAll("[Animal]", values.animalName)
    .replaceAll("[Lien de réservation]", values.bookingUrl);
}
