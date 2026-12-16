const dateFormatter = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const currencyFormatter = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

export function formatFrenchDate(date: Date): string {
  return dateFormatter.format(date);
}

export function formatEuros(amount: number): string {
  return `${currencyFormatter.format(amount)} €`;
}

export function initialsFor(firstName: string, lastName: string): string {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
}

/** Plafonne l'affichage du badge de notifications au-delà de 99 (PROMPT-NOTIFICATIONS.md §B2). */
/** « aucun animal », « 1 animal », « 3 animaux ». */
export function pluralizeAnimals(count: number): string {
  if (count <= 0) return "aucun animal";
  return count === 1 ? "1 animal" : `${count} animaux`;
}

export function formatNotificationBadge(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/**
 * « de Macaire », « d’Andoche », « d’Élodie », « d’Hermès » : l'élision
 * devant une voyelle (accentuée ou non) ou un h, avec l'apostrophe
 * typographique. Pour l'interface seulement ; les e-mails gardent leurs
 * propres textes. Nom vide : « de » seul n'aurait pas de sens, on rend "".
 */
export function deNom(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  return /^[aeiouyhàâäéèêëîïôöùûüÿæœ]/i.test(trimmed) ? `d’${trimmed}` : `de ${trimmed}`;
}

/** Première lettre en majuscule, le reste inchangé : « mercredi 16 décembre » → « Mercredi 16 décembre ». */
export function capitalizeFirst(text: string): string {
  return text ? text.charAt(0).toLocaleUpperCase("fr-FR") + text.slice(1) : text;
}
