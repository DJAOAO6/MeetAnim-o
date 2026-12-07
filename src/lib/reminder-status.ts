/**
 * « À relancer » ou « À venir » se déduit de la date d'échéance, jamais du
 * seul statut enregistré (audit du 2026-12-07, A10) : des relances datées de
 * 2027 restaient « À relancer », et « Lancer les rappels » les aurait
 * envoyées des mois trop tôt. Les statuts DUE et UPCOMING ne disent plus
 * que « pas encore traitée ».
 */

/** Midi aujourd'hui, heure locale : la référence des échéances (dates enregistrées à midi). */
export function reminderReference(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
}

const OPEN_STATUSES: Array<"DUE" | "UPCOMING"> = ["DUE", "UPCOMING"];

/** Relances à faire aujourd'hui (échéance atteinte, pas encore traitées). */
export function dueRemindersWhere(now: Date = new Date()) {
  return { status: { in: OPEN_STATUSES }, dueDate: { lte: reminderReference(now) } };
}

/** Relances pas encore traitées, à échéance future. */
export function upcomingRemindersWhere(now: Date = new Date()) {
  return { status: { in: OPEN_STATUSES }, dueDate: { gt: reminderReference(now) } };
}

/** Statut à montrer : DUE/UPCOMING recalculé d'après la date. */
export function effectiveReminderStatus<S extends string>(status: S, dueDate: Date, now: Date = new Date()): S | "DUE" | "UPCOMING" {
  if (status !== "DUE" && status !== "UPCOMING") return status;
  return dueDate <= reminderReference(now) ? "DUE" : "UPCOMING";
}
