/**
 * Doublons de clients (chantier 6) : une seule règle, partagée par la
 * création à la main, la création rapide d'un rendez-vous, la modification
 * d'une fiche et l'import. Sans base ni session : testé seul.
 *
 * - Certain : même e-mail (sans casse ni espaces). Le serveur refuse de
 *   créer une seconde fiche sans confirmation.
 * - Probable : même téléphone (06…, +33 6…, 0033 6… confondus) avec le même
 *   nom de famille ; ou même nom et prénom, dans n'importe quel ordre, à une
 *   lettre près, dans la même commune (ou commune inconnue d'un côté). Le
 *   professionnel est seulement averti : deux homonymes existent, et deux
 *   personnes d'un même foyer partagent souvent un numéro.
 */

export type ClientIdentity = { firstName: string; lastName: string; email: string; phone: string; city: string };
export type DuplicateLevel = "certain" | "probable";
export type DuplicateReason = "email" | "phone" | "name";

/** Minuscules, sans accents, tirets ni ponctuation, espaces simples. */
export function plainText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function emailKey(value: string): string {
  return value.trim().toLowerCase();
}

/** Le même numéro français, quelle que soit sa forme ; vide s'il est trop court pour comparer. */
export function phoneKey(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0033")) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith("33") && digits.length === 11) digits = `0${digits.slice(2)}`;
  return digits.length >= 9 ? digits : "";
}

/** Nom et prénom sans ordre, sans espace : « Dupont Marie » = « marie dupont » = « Marie Du-Pont ». */
export function nameKey(identity: Pick<ClientIdentity, "firstName" | "lastName">): string {
  return [plainText(identity.firstName), plainText(identity.lastName)].map((part) => part.replace(/ /g, "")).sort().join("|");
}

/** Au plus une lettre ajoutée, retirée ou changée. */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

export function duplicateOf(input: ClientIdentity, candidate: ClientIdentity): { level: DuplicateLevel; reason: DuplicateReason } | null {
  const email = emailKey(input.email);
  if (email && email === emailKey(candidate.email)) return { level: "certain", reason: "email" };

  const phone = phoneKey(input.phone);
  if (phone && phone === phoneKey(candidate.phone) && plainText(input.lastName) === plainText(candidate.lastName)) {
    return { level: "probable", reason: "phone" };
  }

  const name = nameKey(input);
  const other = nameKey(candidate);
  // Une faute de frappe ne compte que sur un nom assez long : « Lea » et
  // « Leo » sont deux prénoms, pas une faute.
  const sameName = name === other || (name.length >= 8 && withinOneEdit(name, other));
  if (input.firstName.trim() && input.lastName.trim() && sameName) {
    const city = plainText(input.city);
    const otherCity = plainText(candidate.city);
    if (!city || !otherCity || city === otherCity) return { level: "probable", reason: "name" };
  }
  return null;
}

export type DuplicateMatch<T> = { client: T; level: DuplicateLevel; reason: DuplicateReason };

/** Les fiches qui ressemblent à `input`, les certaines d'abord ; jamais `excludeId` (la fiche modifiée). */
export function findDuplicates<T extends ClientIdentity & { id: string }>(input: ClientIdentity, candidates: T[], excludeId?: string, limit = 3): DuplicateMatch<T>[] {
  const matches: DuplicateMatch<T>[] = [];
  for (const client of candidates) {
    if (client.id === excludeId) continue;
    const match = duplicateOf(input, client);
    if (match) matches.push({ client, ...match });
  }
  return matches.sort((a, b) => (a.level === b.level ? 0 : a.level === "certain" ? -1 : 1)).slice(0, limit);
}
