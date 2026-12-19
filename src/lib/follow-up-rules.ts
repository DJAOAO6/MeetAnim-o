import type { FollowUpRule, FollowUpUnit, ReminderSettings } from "@/data/settings";

export const FOLLOW_UP_UNITS: FollowUpUnit[] = ["jours", "semaines", "mois"];
/** Bornes du nombre tapé, par unité (deux ans au plus). */
export const FOLLOW_UP_MAX: Record<FollowUpUnit, number> = { jours: 730, semaines: 104, mois: 24 };
export const MAX_FOLLOW_UP_RULES = 3;
export const MAX_FOLLOW_UP_MESSAGE_LENGTH = 2000;
export const LEGACY_FOLLOW_UP_ID = "legacy";

const DAYS_PER_UNIT: Record<FollowUpUnit, number> = { jours: 1, semaines: 7, mois: 30.44 };

export type FollowUpDelay = { amount: number; unit: FollowUpUnit };

/** Durée approchée en jours, pour trier et comparer des délais d'unités différentes. */
export function delayDays(delay: FollowUpDelay): number {
  return delay.amount * DAYS_PER_UNIT[delay.unit];
}

/** « 6 mois », « 3 semaines », « 1 jour ». */
export function delayText(delay: FollowUpDelay): string {
  if (delay.unit === "mois") return `${delay.amount} mois`;
  const word = delay.unit === "jours" ? "jour" : "semaine";
  return `${delay.amount} ${word}${delay.amount > 1 ? "s" : ""}`;
}

/** Une règle enregistrée avant le choix de l'unité n'avait que des mois. */
export function normalizeFollowUpRule(rule: FollowUpRule): FollowUpRule {
  if (Number.isFinite(rule.amount) && rule.unit) return rule;
  return { id: rule.id, amount: rule.monthsAfter ?? 6, unit: "mois", message: rule.message };
}

const LEGACY_MONTHS: Record<ReminderSettings["defaultDelay"], number | null> = { "3 mois": 3, "6 mois": 6, "12 mois": 12, Aucun: null };

/**
 * Les relances réglées. Avant 2026-12, une seule : defaultDelay et
 * messageTemplate. Elle devient la première, sans rien changer d'autre.
 */
export function followUpRulesOf(settings: ReminderSettings): FollowUpRule[] {
  if (Array.isArray(settings.followUpRules)) return settings.followUpRules.map(normalizeFollowUpRule);
  return [{ id: LEGACY_FOLLOW_UP_ID, amount: LEGACY_MONTHS[settings.defaultDelay] ?? 6, unit: "mois", message: settings.messageTemplate }];
}

/** Relecture côté serveur : nombre entier dans les bornes, messages bornés, au plus trois, triés. */
export function sanitizeFollowUpRules(input: unknown): FollowUpRule[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const rules: FollowUpRule[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const rule = normalizeFollowUpRule(raw as FollowUpRule);
    const id = typeof rule.id === "string" && /^[\w-]{1,40}$/.test(rule.id) ? rule.id : null;
    const unit = FOLLOW_UP_UNITS.includes(rule.unit) ? rule.unit : null;
    const amount = Number(rule.amount);
    if (!id || !unit || seen.has(id) || !Number.isInteger(amount) || amount < 1 || amount > FOLLOW_UP_MAX[unit]) continue;
    seen.add(id);
    rules.push({ id, amount, unit, message: typeof rule.message === "string" ? rule.message.slice(0, MAX_FOLLOW_UP_MESSAGE_LENGTH) : "" });
    if (rules.length >= MAX_FOLLOW_UP_RULES) break;
  }
  return rules.sort((first, second) => delayDays(first) - delayDays(second));
}

/**
 * Les délais d'une séance : la première relance suit le délai conseillé de
 * la prestation quand elle en a un, les suivantes gardent le leur s'il vient
 * après. Une prestation sans relance (« Aucun ») n'en programme aucune.
 */
export function followUpDelaysFor(rules: FollowUpRule[], serviceMonths: number | null | undefined): FollowUpDelay[] {
  if (serviceMonths === null) return [];
  const delays: FollowUpDelay[] = rules.map(normalizeFollowUpRule).map((rule) => ({ amount: rule.amount, unit: rule.unit })).sort((first, second) => delayDays(first) - delayDays(second));
  if (delays.length === 0) return serviceMonths ? [{ amount: serviceMonths, unit: "mois" }] : [];
  if (serviceMonths) delays[0] = { amount: serviceMonths, unit: "mois" };
  return delays.filter((delay, index) => index === 0 || delayDays(delay) > delayDays(delays[index - 1]));
}

/** Le message de la relance dont le délai est le plus proche de l'écart réel (en jours). */
export function followUpMessageFor(rules: FollowUpRule[], daysElapsed: number, fallback: string): string {
  const withText = rules.map(normalizeFollowUpRule).filter((rule) => rule.message.trim());
  if (withText.length === 0) return fallback;
  return withText.reduce((best, rule) => (Math.abs(delayDays(rule) - daysElapsed) < Math.abs(delayDays(best) - daysElapsed) ? rule : best)).message;
}

/** Le délai lisible le plus proche d'un écart en jours (« 6 mois », « 3 semaines »). */
export function elapsedText(days: number): string {
  if (days >= 28) return delayText({ amount: Math.max(1, Math.round(days / 30.44)), unit: "mois" });
  if (days >= 7 && days % 7 === 0) return delayText({ amount: days / 7, unit: "semaines" });
  return delayText({ amount: Math.max(1, Math.round(days)), unit: "jours" });
}

/** Remplit les repères du modèle ([Prénom], [Animal], [Durée], [Lien de réservation]). */
export function fillFollowUpTemplate(template: string, values: { firstName: string; animalName: string; delay: string; bookingUrl: string }): string {
  return template
    .replaceAll("[Prénom]", values.firstName)
    .replaceAll("[Durée]", values.delay)
    .replaceAll("[Animal]", values.animalName)
    .replaceAll("[Lien de réservation]", values.bookingUrl);
}
