import type { AnimalPlaceAddress, AnimalPlaceRef } from "@/data/places";
import type { ClientDocumentKind } from "@/lib/client-documents";

export type Consultation = {
  id: string;
  date: string;
  /** Rendez-vous réalisé qui a créé la séance : son compte rendu du Studio s'y rattache. */
  appointmentId: string | null;
  service: string;
  mode: "Cabinet" | "Domicile";
  price: string;
  summary: string;
  status: "Terminé" | "Annulé";
};

/** Fichier joint à la fiche (sans son contenu, servi par /api/client-documents/[id]). */
export type ClientDocument = {
  id: string;
  name: string;
  fileName: string;
  kind: ClientDocumentKind;
  type: "PDF" | "Image";
  size: number;
  /** Date d'ajout, déjà mise en forme. */
  addedOn: string;
  animalId: string | null;
  consultationId: string | null;
  /** Recopiés à la suppression de l'animal ou du client (documents conservés). */
  formerAnimalName: string | null;
  formerClientName: string | null;
};

export type Animal = {
  id: string;
  name: string;
  species: string;
  breed: string;
  /** Âge à afficher : calculé depuis la date de naissance si elle est connue. */
  age: string;
  /** Âge saisi en texte (« environ 8 ans »), pour les animaux sans date. */
  ageText: string;
  /** Date de naissance AAAA-MM-JJ, ou null. */
  birthDate: string | null;
  birthDateApproximate: boolean;
  weight: string;
  sex: string;
  avatar: string;
  avatarBackground: string;
  photo?: string;
  history: string;
  conditions: string;
  treatments: string;
  notes: string;
  /** Rappels encore à faire, du plus proche au plus lointain. */
  reminders: AnimalReminder[];
  consultations: Consultation[];
  /** Lieu où vit l'animal s'il ne vit pas chez son propriétaire (phase 8.9). */
  place: AnimalPlaceRef | null;
};

/** Un rappel programmé, pas encore envoyé (dueDate : AAAA-MM-JJ). */
export type AnimalReminder = { dueDate: string; note: string };

export type Client = {
  id: string;
  firstName: string;
  lastName: string;
  initials: string;
  phone: string;
  email: string;
  city: string;
  postalCode: string;
  address: string;
  status: "Actif" | "Inactif";
  /** Archivé (chantier C5) : hors de la liste courante, restaurable. */
  archivedAt: string | null;
  lastConsultation: string;
  createdAt: string;
  animals: Animal[];
  /** Liens vers la carte des clients, pour lui et par animal (getClientById seulement). */
  mapLinks?: { client: string | null; animals: Record<string, string | null> };
  /** Documents joints : chargés seulement pour la fiche (getClientById). */
  documents?: ClientDocument[];
};

export type ClientPickerAnimal = {
  id: string;
  name: string;
  species: string;
  /** « Golden Retriever », « 3 ans » : ce qui permet de reconnaître l'animal
      quand un client en a plusieurs de la même espèce. */
  breed: string;
  age: string;
  /** Lieu de l'animal : l'adresse d'un rendez-vous à domicile s'y prérempli. */
  place?: AnimalPlaceAddress | null;
};

export type ClientPickerOption = {
  id: string;
  firstName: string;
  lastName: string;
  address: string;
  city: string;
  // Téléphone et email : la recherche de client à la prise de rendez-vous se
  // fait très souvent par téléphone — c'est le numéro qui s'affiche sur
  // l'écran pendant l'appel, pas le nom. Ils servent aussi à distinguer deux
  // homonymes avant de choisir.
  phone: string;
  email: string;
  animals: ClientPickerAnimal[];
};
