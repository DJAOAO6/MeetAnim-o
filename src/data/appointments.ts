import type { AnimalSpecies } from "@/data/species";

export type AppointmentMode = "cabinet" | "home";
export type AppointmentStatus = "pending" | "confirmed" | "completed" | "cancelled";

export type Appointment = {
  id: string;
  date: string;
  start: string;
  duration: number;
  clientId?: string;
  clientName: string;
  clientPhone?: string;
  /** La fiche du client a une adresse e-mail : on peut proposer de le prévenir. */
  clientHasEmail?: boolean;
  animalId?: string;
  animalName: string;
  animalSpecies?: AnimalSpecies;
  /**
   * Adresse de la photo de l'animal (/api/animals/…/photo?v=…), chantier 7.
   * null : pas de photo ; absente : pas encore connue (rendez-vous renvoyé
   * par une action), l'agenda garde alors celle qu'il connaissait.
   */
  animalPhoto?: string | null;
  /** Lien vers sa position sur la carte des clients ; null : inconnue ; absent : comme animalPhoto. */
  mapHref?: string | null;
  /**
   * À domicile, sans position propre (adresse non choisie dans la liste) :
   * celle du client, si c'est bien son adresse. Pour le petit plan seulement,
   * jamais enregistrée sur le rendez-vous.
   */
  clientPoint?: { lat: number; lng: number } | null;
  serviceName: string;
  mode: AppointmentMode;
  location: string;
  price: number;
  status: AppointmentStatus;
  notes: string;
  // Géocodage (Géoplateforme IGN, comme la réservation publique) : bonus
  // pour l'estimation de trajet (avertissement d'incompatibilité géographique,
  // refonte tournées phase 3.3) — absent tant que l'adresse d'un rendez-vous
  // à domicile n'a pas été sélectionnée via l'autocomplétion.
  postalCode?: string;
  city?: string;
  latitude?: number;
  /** Rendez-vous pris pendant une intervention de secteur. */
  interventionId?: string;
  /** À domicile, saisi à la main, mais dans une intervention de secteur (calculé, voir sector-visits.ts). */
  inSector?: boolean;
  longitude?: number;
  /** Visite multi-animaux (chantier C6) : les rendez-vous d'un même lot la partagent. */
  visitGroupId?: string;
  /** Réalisé par la tâche planifiée, l'heure passée (chantier C7). */
  completedAutomatically?: boolean;
  /**
   * Demande à plusieurs horaires (chantier C8) : ceux proposés par le client,
   * par ordre de préférence, tant que le professionnel n'en a pas retenu un.
   */
  slotOptions?: AppointmentSlotOption[];
  /** Échéance d'une demande à plusieurs horaires (ISO) : sans réponse d'ici là, elle expire. */
  expiresAt?: string;
  /** Demande en attente : quand elle est arrivée (ISO), pour « il y a 2 h » sur l'accueil. */
  requestedAt?: string;
  /**
   * Demande annulée par expiration (sans réponse à temps), et non par le
   * professionnel : affichée « Expirée », en gris (décision du 2026-12-16).
   * Lue dans le journal d'audit, sans colonne dédiée.
   */
  expired?: boolean;
};

export type AppointmentSlotOption = { id: string; date: string; start: string; rank: number };

export const appointmentStatusLabels: Record<AppointmentStatus, string> = {
  pending: "En attente",
  confirmed: "Confirmé",
  completed: "Terminé",
  cancelled: "Annulé",
};
