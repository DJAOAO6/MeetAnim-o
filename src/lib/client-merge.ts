import "server-only";

import type { GeocodePrecision } from "@/generated/prisma/client";
import type { ScopedPrismaClient } from "@/lib/db";
import { mergedAnimal, mergedContact, pairAnimals, type MergeAnimal } from "@/lib/client-merge-plan";

const contactSelect = {
  id: true, firstName: true, lastName: true, phone: true, email: true, city: true, postalCode: true, address: true,
  latitude: true, longitude: true, geocodedAt: true, geocodePrecision: true, archivedAt: true,
} as const;

const animalSelect = {
  id: true, name: true, species: true, breed: true, age: true, birthDate: true, birthDateApproximate: true, weight: true, sex: true,
  photo: true, history: true, conditions: true, treatments: true, notes: true, reminderLabel: true, reminderDate: true,
} as const;

export type ClientMerge = { keptId: string; removedId: string; removedName: string; removedEmail: string; movedAnimals: number; joinedAnimals: number; movedAppointments: number };

/**
 * Réunit deux fiches d'un même client (chantier 6) : tout ce qui est rangé
 * sous la fiche retirée passe sur la fiche gardée, puis la fiche retirée est
 * supprimée. Contrairement à la suppression d'un client (client-erasure.ts),
 * rien n'est anonymisé ni annulé : les rendez-vous, comptes rendus,
 * documents et relances changent seulement de fiche.
 *
 * - Animaux de même nom et même espèce : réunis en un seul (séances,
 *   rendez-vous, relances, documents passent sur l'animal gardé).
 * - Champs vides de la fiche gardée : complétés (mergedContact).
 * - Tout dans une transaction : en cas d'erreur, aucune des deux fiches ne
 *   change. Les deux fiches doivent être de l'espace (db cloisonné).
 */
export async function mergeClients(db: ScopedPrismaClient, keptId: string, removedId: string): Promise<ClientMerge | null> {
  if (!keptId || !removedId || keptId === removedId) return null;
  const [kept, removed] = await Promise.all([
    db.client.findUnique({ where: { id: keptId }, select: { ...contactSelect, animals: { select: animalSelect } } }),
    db.client.findUnique({ where: { id: removedId }, select: { ...contactSelect, animals: { select: animalSelect } } }),
  ]);
  if (!kept || !removed) return null;

  const pairs = pairAnimals<MergeAnimal>(kept.animals, removed.animals);
  const joined = new Set(pairs.map((pair) => pair.remove.id));
  const moved = removed.animals.filter((animal) => !joined.has(animal.id));

  const movedAppointments = await db.$transaction(async (tx) => {
    for (const pair of pairs) {
      const from = pair.remove.id;
      const to = pair.keep.id;
      await tx.consultation.updateMany({ where: { animalId: from }, data: { animalId: to } });
      await tx.appointment.updateMany({ where: { animalId: from }, data: { animalId: to } });
      await tx.reminder.updateMany({ where: { animalId: from }, data: { animalId: to, clientId: keptId } });
      await tx.clientDocument.updateMany({ where: { animalId: from }, data: { animalId: to } });
      await tx.studioDocument.updateMany({ where: { animalId: from }, data: { animalId: to } });
      const update = mergedAnimal(pair.keep, pair.remove);
      if (Object.keys(update).length > 0) await tx.animal.update({ where: { id: to }, data: update });
      await tx.animal.delete({ where: { id: from } });
    }
    if (moved.length > 0) {
      await tx.animal.updateMany({ where: { id: { in: moved.map((animal) => animal.id) } }, data: { clientId: keptId } });
    }
    const appointments = await tx.appointment.updateMany({ where: { clientId: removedId }, data: { clientId: keptId } });
    await tx.reminder.updateMany({ where: { clientId: removedId }, data: { clientId: keptId } });
    await tx.clientDocument.updateMany({ where: { clientId: removedId }, data: { clientId: keptId } });
    await tx.studioDocument.updateMany({ where: { clientId: removedId }, data: { clientId: keptId } });

    const contact = mergedContact(kept, removed);
    // Supprimée avant de compléter : un e-mail repris ne se retrouve jamais
    // sur deux fiches à la fois.
    await tx.client.delete({ where: { id: removedId } });
    if (Object.keys(contact).length > 0) {
      await tx.client.update({
        where: { id: keptId },
        data: { ...contact, geocodePrecision: contact.geocodePrecision as GeocodePrecision | null | undefined },
      });
    }
    return appointments.count;
  });

  return {
    keptId,
    removedId,
    removedName: `${removed.firstName} ${removed.lastName}`.trim(),
    removedEmail: removed.email,
    movedAnimals: moved.length,
    joinedAnimals: pairs.length,
    movedAppointments,
  };
}
