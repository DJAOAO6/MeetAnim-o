/**
 * Fusion de deux fiches d'un même client (chantier 6) : règles pures, sans
 * base, testées à part (tests-unit/client-merge-plan.test.ts).
 *
 * La fiche gardée garde ses valeurs ; un champ vide y est complété par celui
 * de l'autre fiche. Les textes longs (antécédents, notes…) remplis des deux
 * côtés sont mis bout à bout : rien de ce que le praticien a écrit ne se perd.
 */

import { plainText } from "@/lib/client-identity";

export type MergeContact = {
  phone: string;
  email: string;
  city: string;
  postalCode: string | null;
  address: string;
  latitude: number | null;
  longitude: number | null;
  geocodedAt: Date | null;
  geocodePrecision: string | null;
  archivedAt: Date | null;
};

/** Champs de la fiche gardée à changer (seulement ceux qui changent). */
export function mergedContact(keep: MergeContact, remove: MergeContact): Partial<MergeContact> {
  const update: Partial<MergeContact> = {};
  for (const field of ["phone", "email", "city", "address"] as const) {
    if (!keep[field].trim() && remove[field].trim()) update[field] = remove[field];
  }
  if (!keep.postalCode?.trim() && remove.postalCode?.trim()) update.postalCode = remove.postalCode;
  // La position va avec l'adresse : reprise seulement si la fiche gardée
  // n'en a pas, et d'un bloc (précision et date comprises).
  if ((keep.latitude === null || keep.longitude === null) && remove.latitude !== null && remove.longitude !== null) {
    update.latitude = remove.latitude;
    update.longitude = remove.longitude;
    update.geocodedAt = remove.geocodedAt;
    update.geocodePrecision = remove.geocodePrecision;
  }
  // Une des deux fiches est en cours : le client l'est.
  if (keep.archivedAt && !remove.archivedAt) update.archivedAt = null;
  return update;
}

export type MergeAnimal = {
  id: string;
  name: string;
  species: string;
  breed: string;
  age: string;
  birthDate: Date | null;
  birthDateApproximate: boolean;
  weight: string;
  sex: string;
  photo: string | null;
  history: string;
  conditions: string;
  treatments: string;
  notes: string;
  reminderLabel: string | null;
  reminderDate: Date | null;
};

/**
 * Animaux des deux fiches à réunir : même nom (accents, casse et espaces
 * ignorés) et même espèce. Chaque animal de la fiche gardée sert au plus une
 * fois ; les autres animaux passent tels quels sur la fiche gardée.
 */
export function pairAnimals<T extends { id: string; name: string; species: string }>(keep: T[], remove: T[]): Array<{ keep: T; remove: T }> {
  const key = (animal: T) => `${plainText(animal.name).replace(/\s+/g, "")}|${plainText(animal.species)}`;
  const available = new Map<string, T[]>();
  for (const animal of keep) {
    if (!plainText(animal.name)) continue;
    available.set(key(animal), [...(available.get(key(animal)) ?? []), animal]);
  }
  const pairs: Array<{ keep: T; remove: T }> = [];
  for (const animal of remove) {
    const match = available.get(key(animal))?.shift();
    if (match) pairs.push({ keep: match, remove: animal });
  }
  return pairs;
}

const LONG_TEXTS = ["history", "conditions", "treatments", "notes"] as const;
const SHORT_TEXTS = ["breed", "age", "weight", "sex"] as const;

/** Champs de l'animal gardé à changer quand on lui réunit son double. */
export function mergedAnimal(keep: MergeAnimal, remove: MergeAnimal): Partial<MergeAnimal> {
  const update: Partial<MergeAnimal> = {};
  for (const field of SHORT_TEXTS) {
    if (!keep[field].trim() && remove[field].trim()) update[field] = remove[field];
  }
  for (const field of LONG_TEXTS) {
    const kept = keep[field].trim();
    const other = remove[field].trim();
    if (!other || kept === other) continue;
    update[field] = kept ? `${keep[field].trimEnd()}\n\n${other}` : remove[field];
  }
  if (!keep.photo && remove.photo) update.photo = remove.photo;
  if (!keep.birthDate && remove.birthDate) {
    update.birthDate = remove.birthDate;
    update.birthDateApproximate = remove.birthDateApproximate;
  }
  if (!keep.reminderDate && remove.reminderDate) {
    update.reminderDate = remove.reminderDate;
    update.reminderLabel = remove.reminderLabel;
  }
  return update;
}
