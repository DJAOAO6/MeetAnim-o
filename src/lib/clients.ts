import "server-only";
import { getClientMapLinks } from "@/lib/map-spots";
import { animalAgeLabel } from "@/lib/animal-age";
import { cache } from "react";
import { currentDb } from "@/lib/organization";
import { formatEuros, formatFrenchDate, initialsFor } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth/dal";
import { logAudit } from "@/lib/audit";
import { visibleDocumentsWhere } from "@/lib/client-documents";
import { inactiveClientIds } from "@/lib/scheduler/retention";
import { duplicatePairs, type DuplicateLevel, type DuplicateReason } from "@/lib/client-identity";
import type { Animal, Client, ClientDocument, ClientPickerOption, Consultation } from "@/data/clients";
import type { AnimalPlaceKind } from "@/data/places";
import type {
  Animal as DbAnimal,
  Client as DbClient,
  Consultation as DbConsultation,
} from "@/generated/prisma/client";

export const clientInclude = {
  animals: {
    orderBy: { name: "asc" as const },
    include: {
      consultations: { orderBy: { date: "desc" as const } },
      place: { select: { id: true, name: true, kind: true, city: true } },
      // Les rappels encore à faire, le plus proche d'abord (carte « Prochain rappel »).
      reminders: { where: { status: { in: ["DUE" as const, "UPCOMING" as const] } }, orderBy: { dueDate: "asc" as const }, select: { dueDate: true, note: true } },
    },
  },
};

type DbPlaceRef = { id: string; name: string; kind: string; city: string } | null;

type DbReminderRef = { dueDate: Date; note: string | null };

type DbClientWithAnimals = DbClient & {
  animals: Array<DbAnimal & { consultations: DbConsultation[]; place?: DbPlaceRef; reminders?: DbReminderRef[] }>;
};

function mapConsultation(consultation: DbConsultation): Consultation {
  return {
    id: consultation.id,
    date: formatFrenchDate(consultation.date),
    appointmentId: consultation.appointmentId,
    service: consultation.service,
    mode: consultation.mode === "CABINET" ? "Cabinet" : "Domicile",
    price: formatEuros(consultation.price),
    summary: consultation.summary,
    status: consultation.status === "TERMINE" ? "Terminé" : "Annulé",
  };
}

/** Ce que la fiche lit d'un document joint : tout sauf le fichier lui-même. */
export const clientDocumentSelect = {
  id: true, name: true, fileName: true, kind: true, type: true, size: true, createdAt: true, animalId: true, consultationId: true,
  formerAnimalName: true, formerClientName: true,
} as const;

type DbClientDocumentSummary = {
  id: string; name: string; fileName: string; kind: ClientDocument["kind"]; type: "PDF" | "IMAGE"; size: number; createdAt: Date; animalId: string | null; consultationId: string | null;
  formerAnimalName: string | null; formerClientName: string | null;
};

export function mapClientDocument(document: DbClientDocumentSummary): ClientDocument {
  return {
    id: document.id,
    name: document.name,
    fileName: document.fileName,
    kind: document.kind,
    type: document.type === "PDF" ? "PDF" : "Image",
    size: document.size,
    addedOn: formatFrenchDate(document.createdAt),
    animalId: document.animalId,
    consultationId: document.consultationId,
    formerAnimalName: document.formerAnimalName,
    formerClientName: document.formerClientName,
  };
}

/**
 * Documents des clients supprimés (décision du 2026-12-06 : une facture se
 * garde 10 ans), du plus récent au plus ancien.
 */
export async function getKeptDocuments(): Promise<ClientDocument[]> {
  const db = await currentDb();
  const user = await getCurrentUser();
  const documents = await db.clientDocument.findMany({ where: { clientId: null, ...visibleDocumentsWhere(user) }, select: clientDocumentSelect, orderBy: { createdAt: "desc" } });
  return documents.map(mapClientDocument);
}

export async function getKeptDocumentCount(): Promise<number> {
  const db = await currentDb();
  const user = await getCurrentUser();
  return db.clientDocument.count({ where: { clientId: null, ...visibleDocumentsWhere(user) } });
}

export function mapAnimal(animal: DbAnimal & { consultations: DbConsultation[]; place?: DbPlaceRef; reminders?: DbReminderRef[] }): Animal {
  return {
    id: animal.id,
    name: animal.name,
    species: animal.species,
    breed: animal.breed,
    age: animalAgeLabel(animal),
    ageText: animal.age,
    birthDate: animal.birthDate ? animal.birthDate.toISOString().slice(0, 10) : null,
    birthDateApproximate: animal.birthDateApproximate,
    weight: animal.weight,
    sex: animal.sex,
    avatar: animal.avatar,
    avatarBackground: animal.avatarBackground,
    photo: animal.photo ?? undefined,
    history: animal.history,
    conditions: animal.conditions,
    treatments: animal.treatments,
    notes: animal.notes,
    reminders: (animal.reminders ?? []).map((reminder) => ({ dueDate: reminder.dueDate.toISOString().slice(0, 10), note: reminder.note ?? "" })),
    consultations: animal.consultations.map(mapConsultation),
    place: animal.place ? { id: animal.place.id, name: animal.place.name, kind: animal.place.kind as AnimalPlaceKind, city: animal.place.city } : null,
  };
}

export function mapClient(client: DbClientWithAnimals): Client {
  const consultationDates = client.animals.flatMap((animal) => animal.consultations.map((consultation) => consultation.date));
  const lastConsultation = consultationDates.length > 0 ? new Date(Math.max(...consultationDates.map((date) => date.getTime()))) : null;

  return {
    id: client.id,
    firstName: client.firstName,
    lastName: client.lastName,
    initials: initialsFor(client.firstName, client.lastName),
    phone: client.phone,
    email: client.email,
    city: client.city,
    postalCode: client.postalCode ?? "",
    address: client.address,
    status: client.status === "ACTIF" ? "Actif" : "Inactif",
    archivedAt: client.archivedAt ? client.archivedAt.toISOString() : null,
    lastConsultation: lastConsultation ? formatFrenchDate(lastConsultation) : "Aucune séance",
    createdAt: client.createdAt.toISOString(),
    animals: client.animals.map(mapAnimal),
  };
}

export async function getClients(): Promise<Client[]> {
  const db = await currentDb();
  const clients = await db.client.findMany({
    include: clientInclude,
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });

  return clients.map(mapClient);
}

/**
 * Version allégée de getClients(), sans consultations ni documents : sert
 * uniquement à alimenter le sélecteur de client/animal du formulaire de
 * rendez-vous, chargé sur chaque page du dashboard via le layout — mais
 * aussi rechargé par certaines pages (agenda) qui en ont besoin dès le
 * rendu serveur. cache() déduplique ces deux lectures sur une même requête.
 */
export const getClientPickerOptions = cache(async (): Promise<ClientPickerOption[]> => {
  const db = await currentDb();
  const clients = await db.client.findMany({
    // Archivés exclus : ni proposés pour un rendez-vous, ni dans la recherche de l'en-tête.
    where: { archivedAt: null },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      id: true,
      firstName: true,
      lastName: true,
      address: true,
      city: true,
      phone: true,
      email: true,
      animals: {
        select: {
          id: true, name: true, species: true, breed: true, age: true, birthDate: true, birthDateApproximate: true,
          place: { select: { id: true, name: true, kind: true, city: true, address: true, postalCode: true, latitude: true, longitude: true } },
        },
        orderBy: { name: "asc" },
      },
    },
  });

  return clients.map((client) => ({
    ...client,
    animals: client.animals.map(({ birthDate, birthDateApproximate, ...animal }) => ({
      ...animal,
      age: animalAgeLabel({ age: animal.age, birthDate, birthDateApproximate }),
      place: animal.place ? { ...animal.place, kind: animal.place.kind as AnimalPlaceKind, postalCode: animal.place.postalCode ?? "" } : null,
    })),
  }));
});

/** Clients sans rendez-vous depuis trois ans, à signaler au professionnel (RGPD-06, scheduler/retention.ts). */
export async function getInactiveClientIds(): Promise<string[]> {
  return inactiveClientIds(await currentDb());
}

export async function getClientById(id: string): Promise<Client | undefined> {
  const db = await currentDb();
  const user = await getCurrentUser();
  const client = await db.client.findUnique({
    where: { id },
    include: { ...clientInclude, documents: { where: visibleDocumentsWhere(user), select: clientDocumentSelect, orderBy: { createdAt: "desc" } } },
  });

  if (!client) return undefined;
  await logAudit({ userId: user?.id, action: "CLIENT_VIEWED", entityType: "Client", entityId: client.id });

  const mapLinks = (await getClientMapLinks(db, [client.id])).get(client.id);
  return { ...mapClient(client), mapLinks, documents: client.documents.map(mapClientDocument) };
}

/** Une fiche d'une paire « Doublons à vérifier », avec de quoi les comparer. */
export type DuplicateSide = { id: string; name: string; email: string; phone: string; city: string; archived: boolean; animals: string[]; appointments: number };
export type DuplicatePairView = { key: string; level: DuplicateLevel; reason: DuplicateReason; first: DuplicateSide; second: DuplicateSide };

/**
 * Paires de fiches semblables de l'espace (chantier 6), pour les fusionner
 * depuis l'écran « Doublons à vérifier ». Lecture seule ; l'appelant vérifie
 * le droit de supprimer des clients.
 */
export async function getDuplicatePairs(): Promise<DuplicatePairView[]> {
  const db = await currentDb();
  const clients = await db.client.findMany({
    select: {
      id: true, firstName: true, lastName: true, email: true, phone: true, city: true, archivedAt: true,
      animals: { select: { name: true }, orderBy: { name: "asc" } },
      _count: { select: { appointments: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  const side = (client: (typeof clients)[number]): DuplicateSide => ({
    id: client.id,
    name: `${client.firstName} ${client.lastName}`.trim(),
    email: client.email,
    phone: client.phone,
    city: client.city,
    archived: client.archivedAt !== null,
    animals: client.animals.map((animal) => animal.name),
    appointments: client._count.appointments,
  });
  return duplicatePairs(clients).map((pair) => ({
    key: `${pair.first.id}|${pair.second.id}`,
    level: pair.level,
    reason: pair.reason,
    first: side(pair.first),
    second: side(pair.second),
  }));
}
