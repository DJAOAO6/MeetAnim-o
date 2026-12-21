import type { PracticeMode } from "@/lib/practice-mode";

export type AnimalType = "Chien" | "Chat" | "Cheval" | "NAC" | "Petit ruminant";

export type ProfileSettings = {
  firstName: string;
  lastName: string;
  profession: string;
  company: string;
  phone: string;
  email: string;
  address: string;
  postalCode: string;
  city: string;
  location: string;
  /** Secteur d'intervention (C4) : commune de départ, coordonnées, rayon (null = pas de limite). */
  serviceAreaLabel: string | null;
  serviceAreaLatitude: number | null;
  serviceAreaLongitude: number | null;
  serviceAreaRadiusKm: number | null;
  bio: string;
  slug: string;
  photo: string;
  logo: string;
  // Page publique de réservation — profil public (refonte 2026-09). `bio`
  // ci-dessus est le contenu détaillé de "À propos" ; tagline est le texte
  // très court affiché dans le bandeau d'en-tête, jamais le même texte aux
  // deux endroits.
  tagline: string | null;
  coverPicture: string | null;
  website: string | null;
  facebook: string | null;
  instagram: string | null;
  linkedin: string | null;
  registrationNumber: string | null;
  /** Identifiants de src/lib/payment-methods.ts. */
  paymentMethods: string[];
  acceptedPayments: string | null;
  cabinetName: string | null;
  cabinetInstructions: string | null;
  parkingInformation: string | null;
  accessibilityInformation: string | null;
  showPhonePublicly: boolean;
  showAddressPublicly: boolean;
  showHoursPublicly: boolean;
  showSocialsPublicly: boolean;
  showPaymentsPublicly: boolean;
  /** Voir src/lib/practice-mode.ts : permanent, distinct d'une fermeture. */
  practiceMode: PracticeMode;
  /** Point de départ des tournées quand il n'y a pas de cabinet. Privé. */
  departureLabel: string | null;
  departureAddress: string | null;
};

export type TravelFeeMode = "fixed" | "zone" | "kilometric";

export type ServiceSettings = {
  id: string;
  name: string;
  description: string;
  duration: number;
  animals: AnimalType[];
  cabinetEnabled: boolean;
  cabinetPrice: number;
  homeEnabled: boolean;
  homePrice: number;
  travelFeesEnabled: boolean;
  travelFeeMode: TravelFeeMode;
  fixedTravelFee: number;
  zoneFees: Record<string, number>;
  kilometricRate: number;
  /** « Délai général » : suit les Paramètres › Rappels. « Aucun » : pas de relance. */
  suggestedReminder: "Délai général" | "3 mois" | "6 mois" | "12 mois" | "Aucun";
  active: boolean;
  // Photo uploadée par le professionnel (data URI) ; absente si aucune photo
  // n'a encore été choisie, auquel cas une photo générique par espèce est
  // utilisée à l'affichage.
  photoUrl: string | null;
};

export type TimeSlot = {
  id: string;
  start: string;
  end: string;
  cabinet: boolean;
  home: boolean;
};

export type DayAvailability = {
  id: string;
  label: string;
  enabled: boolean;
  slots: TimeSlot[];
};

export type ClosureScope = "Cabinet uniquement" | "Domicile uniquement" | "Tout fermer";

/**
 * Libellés affichés d'une fermeture. La valeur « Tout fermer » reste en base,
 * mais se lisait « toute la journée » (recette du 2026-12-15, QA-01) : elle
 * veut dire « cabinet et domicile », sur les heures indiquées.
 */
export const closureScopeLabels: Record<ClosureScope, string> = {
  "Cabinet uniquement": "Cabinet uniquement",
  "Domicile uniquement": "Domicile uniquement",
  "Tout fermer": "Cabinet et domicile",
};

/** « toute la journée » ou « de 14:00 à 18:30 ». */
export function closureHoursLabel(closure: { start: string; end: string }): string {
  return closure.start === "00:00" && closure.end === "23:59" ? "toute la journée" : `de ${closure.start} à ${closure.end}`;
}

/**
 * Fermeture exceptionnelle : une période pendant laquelle les clients ne
 * peuvent pas réserver, le cabinet, le domicile ou les deux.
 *
 * `date` est le premier jour, `endDate` le dernier (absent = une seule
 * journée) : une fermeture du 25/09 au 02/10 est donc une seule ligne, et
 * elle cesse de s'appliquer d'elle-même passé sa date de fin — la
 * réouverture est automatique par construction, sans tâche de fond.
 *
 * `start`/`end` bornent les heures concernées dans chacune de ces journées :
 * une fermeture d'une semaine entière va simplement de 00:00 à 23:59.
 */
export type ExceptionalClosure = {
  id: string;
  date: string;
  /** Dernier jour inclus. Absent : la fermeture ne dure qu'un jour. */
  endDate?: string;
  start: string;
  end: string;
  scope: ClosureScope;
  reason: string;
};

/**
 * Ouverture exceptionnelle : une plage ouverte un jour précis, en plus des
 * horaires habituels. C'est l'action la plus explicite du praticien : elle
 * l'emporte sur une fermeture ou des vacances couvrant la même période
 * (voir getDayAvailability).
 */
export type ExceptionalOpening = {
  id: string;
  date: string;
  start: string;
  end: string;
  cabinet: boolean;
  home: boolean;
  reason: string;
};

export type Vacation = {
  id: string;
  startDate: string;
  endDate: string;
};

export type AvailabilitySettings = {
  days: DayAvailability[];
  /**
   * Message affiché aux visiteurs sur la page de réservation (300 caractères
   * au plus). Vide = rien n'est affiché, plutôt qu'un encart inutile.
   */
  publicMessage?: string;
  travelBuffer: number;
  /**
   * Pause bloquée après chaque rendez-vous, au cabinet comme à domicile (en
   * minutes ; 0 = aucune). À domicile, elle s'ajoute au temps de trajet :
   * voir occupiedMinutes (booking-validation.ts).
   */
  breakAfterAppointment: number;
  closures: ExceptionalClosure[];
  /** Ouvertures exceptionnelles (absentes des profils plus anciens : [] à la lecture). */
  openings: ExceptionalOpening[];
  /**
   * Réservation publique (chantier C8) : le client peut proposer 2 ou 3
   * horaires, que le professionnel départage. Désactivé par défaut.
   */
  allowMultipleSlotRequests?: boolean;
  vacations: Vacation[];
  // Valeur pré-remplie à la création d'une nouvelle prestation (Prestations) —
  // chaque prestation reste ensuite librement modifiable individuellement,
  // ceci n'est qu'un point de départ.
  defaultAppointmentDuration: number;
  // Granularité de la grille horaire proposée (créneaux alignés sur ce pas,
  // ex. 9h00/9h15/9h30…), indépendamment de la durée de la prestation
  // choisie — utilisé par generateCandidateStarts (booking-validation.ts).
  // 0 = "Désactivé" : les créneaux s'enchaînent sur la durée de la
  // prestation elle-même plutôt que sur une grille fixe.
  slotInterval: number;
};

export type ReminderRecipient = "client" | "professional";

/** Un rappel automatique avant rendez-vous (rappels multiples, 2026-12). */
export type AppointmentReminderRule = {
  id: string;
  /** Délai avant le début du rendez-vous, en heures. */
  hoursBefore: number;
  recipient: ReminderRecipient;
  /** Mot personnel ajouté au rappel (vide : le message habituel seul). */
  message: string;
};

/** Une relance après séance (2026-12) : combien de mois après, et quel message. */
export type FollowUpUnit = "jours" | "semaines" | "mois";
export type FollowUpRule = {
  id: string;
  /** Délai tapé par le professionnel : un nombre et son unité. */
  amount: number;
  unit: FollowUpUnit;
  message: string;
  /** Ancienne forme (en mois seulement), relue par normalizeFollowUpRule. */
  monthsAfter?: number;
};

export type ReminderSettings = {
  defaultDelay: "3 mois" | "6 mois" | "12 mois" | "Aucun";
  messageTemplate: string;
  /**
   * Relances multiples (2026-12). Absent : une seule relance, décrite par
   * defaultDelay et messageTemplate (voir followUpRulesOf).
   */
  followUpRules?: FollowUpRule[];
  /** Les relances échues partent seules par e-mail (absent : oui). */
  followUpAutoSend?: boolean;
  /** Mise en service de l'envoi automatique : seules les relances créées depuis partent seules. */
  followUpAutoSince?: string | null;
  appointmentReminderEnabled: boolean;
  appointmentReminderDelay: "24 heures avant" | "48 heures avant";
  /**
   * Rappels multiples (2026-12). Absent : réglages d'avant, décrits par les
   * deux champs ci-dessus (voir reminderRulesOf).
   */
  appointmentReminderRules?: AppointmentReminderRule[];
  /** Rendez-vous confirmés passés marqués « réalisés » automatiquement (chantier C7). */
  autoCompleteAppointments: boolean;
  /**
   * Mise en service de l'automatisme (ISO), posée par son premier passage
   * ou quand on le réactive : rien de terminé avant n'est touché.
   */
  autoCompleteSince?: string | null;
  /** Récap du lendemain envoyé le soir au professionnel (2026-12). */
  dailyDigestEnabled: boolean;
  /** Heure d'envoi du récap, heure de Paris (17 à 22). */
  dailyDigestHour: number;
};

export type SettingsState = {
  profile: ProfileSettings;
  services: ServiceSettings[];
  availability: AvailabilitySettings;
  reminders: ReminderSettings;
  publicColor: string;
};

// Plus de valeurs par défaut par nom de zone : les zones réelles sont
// configurées dans Tournées, pas connues statiquement ici — AUDIT_COMPLET.md
// P2-22. Une prestation en mode "zone" démarre donc sans frais tant que le
// praticien ne les a pas saisis pour ses zones réelles dans ServiceModal.
const defaultZoneFees: Record<string, number> = {};

export const initialSettings: SettingsState = {
  // Toujours remplacé par le profil réel du cabinet à l'affichage : vide,
  // pour qu'aucune identité ne puisse apparaître par défaut.
  profile: {
    firstName: "",
    lastName: "",
    profession: "",
    company: "",
    phone: "",
    email: "",
    address: "",
    postalCode: "",
    city: "",
    location: "",
    serviceAreaLabel: null,
    serviceAreaLatitude: null,
    serviceAreaLongitude: null,
    serviceAreaRadiusKm: null,
    bio: "",
    slug: "",
    photo: "",
    logo: "",
    tagline: null,
    coverPicture: null,
    website: null,
    facebook: null,
    instagram: null,
    linkedin: null,
    registrationNumber: null,
    paymentMethods: [],
    acceptedPayments: null,
    cabinetName: null,
    cabinetInstructions: null,
    parkingInformation: null,
    accessibilityInformation: null,
    showPhonePublicly: true,
    showAddressPublicly: true,
    showHoursPublicly: true,
    showSocialsPublicly: true,
    showPaymentsPublicly: true,
    practiceMode: "BOTH",
    departureLabel: null,
    departureAddress: null,
  },
  services: [
    {
      id: "service-osteo-canine",
      name: "Ostéopathie canine",
      description: "Bilan complet et séance d’ostéopathie pour chien.",
      duration: 60,
      animals: ["Chien"],
      cabinetEnabled: true,
      cabinetPrice: 60,
      homeEnabled: true,
      homePrice: 70,
      travelFeesEnabled: true,
      travelFeeMode: "zone",
      fixedTravelFee: 10,
      zoneFees: { ...defaultZoneFees },
      kilometricRate: 0.6,
      suggestedReminder: "6 mois",
      active: true,
      photoUrl: null,
    },
    {
      id: "service-osteo-equine",
      name: "Ostéopathie équine",
      description: "Consultation à domicile adaptée au cheval.",
      duration: 90,
      animals: ["Cheval"],
      cabinetEnabled: false,
      cabinetPrice: 0,
      homeEnabled: true,
      homePrice: 90,
      travelFeesEnabled: true,
      travelFeeMode: "fixed",
      fixedTravelFee: 15,
      zoneFees: { ...defaultZoneFees },
      kilometricRate: 0.6,
      suggestedReminder: "6 mois",
      active: true,
      photoUrl: null,
    },
    {
      id: "service-massage-canin",
      name: "Massage canin",
      description: "Massage de détente et récupération musculaire.",
      duration: 45,
      animals: ["Chien"],
      cabinetEnabled: true,
      cabinetPrice: 50,
      homeEnabled: true,
      homePrice: 55,
      travelFeesEnabled: false,
      travelFeeMode: "fixed",
      fixedTravelFee: 0,
      zoneFees: { ...defaultZoneFees },
      kilometricRate: 0.6,
      suggestedReminder: "3 mois",
      active: true,
      photoUrl: null,
    },
  ],
  availability: {
    travelBuffer: 30,
    breakAfterAppointment: 0,
    days: [
      { id: "monday", label: "Lundi", enabled: true, slots: [
        { id: "mon-1", start: "09:00", end: "12:00", cabinet: true, home: true },
        { id: "mon-2", start: "14:00", end: "18:00", cabinet: false, home: true },
      ] },
      { id: "tuesday", label: "Mardi", enabled: true, slots: [{ id: "tue-1", start: "09:00", end: "17:00", cabinet: true, home: true }] },
      { id: "wednesday", label: "Mercredi", enabled: true, slots: [{ id: "wed-1", start: "09:00", end: "18:00", cabinet: true, home: false }] },
      { id: "thursday", label: "Jeudi", enabled: true, slots: [{ id: "thu-1", start: "09:00", end: "18:00", cabinet: false, home: true }] },
      { id: "friday", label: "Vendredi", enabled: true, slots: [{ id: "fri-1", start: "09:00", end: "16:00", cabinet: true, home: true }] },
      { id: "saturday", label: "Samedi", enabled: false, slots: [] },
      { id: "sunday", label: "Dimanche", enabled: false, slots: [] },
    ],
    openings: [],
    allowMultipleSlotRequests: false,
    closures: [
      { id: "closure-1", date: "2026-09-14", start: "14:00", end: "18:00", scope: "Cabinet uniquement", reason: "Formation" },
    ],
    vacations: [],
    defaultAppointmentDuration: 45,
    slotInterval: 15,
  },
  reminders: {
    defaultDelay: "6 mois",
    messageTemplate: "Bonjour [Prénom],\n\nCela fait bientôt [Durée] depuis la dernière séance de [Animal].\n\nSi vous souhaitez prévoir une nouvelle consultation, vous pouvez prendre rendez-vous ici :\n\n[Lien de réservation]",
    appointmentReminderEnabled: true,
    appointmentReminderDelay: "24 heures avant",
    autoCompleteAppointments: true,
    dailyDigestEnabled: true,
    dailyDigestHour: 19,
  },
  publicColor: "#2F7A6E",
};
