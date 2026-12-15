export type ReminderStatus = "À relancer" | "Rappel envoyé" | "RDV repris" | "Ignoré" | "À venir";

export type Reminder = {
  id: string;
  clientId: string;
  clientName: string;
  clientFirstName: string;
  clientEmail: string;
  animalId: string;
  animalName: string;
  animalSpecies: string;
  lastConsultation: string;
  delay: "3 mois" | "6 mois" | "12 mois" | "Date personnalisée";
  dueDate: string;
  status: ReminderStatus;
  /**
   * Jour du dernier traitement (envoi, rendez-vous repris, ignoré), tiré de
   * la dernière modification : une relance envoyée aujourd'hui compte dans
   * « Ce mois-ci » même si elle était prévue il y a des mois (QA-09).
   */
  handledDate?: string;
  note?: string;
};

export type ReminderClientOption = {
  id: string;
  name: string;
  animals: Array<{ id: string; name: string; species: string }>;
};
