import type { AnimalSpecies } from "@/data/species";

/** L'unité affichée ; les flèches passent d'un mois, d'un trimestre ou d'une année à l'autre. */
export type StatsPeriod = "month" | "quarter" | "year" | "custom";
export type StatsSpecies = "all" | AnimalSpecies;
export type StatsPlace = "all" | "DOMICILE" | "CABINET";

export const periodOptions: Array<{ value: StatsPeriod; label: string }> = [
  { value: "month", label: "Par mois" },
  { value: "quarter", label: "Par trimestre" },
  { value: "year", label: "Par année" },
  { value: "custom", label: "Dates au choix" },
];

export const speciesOptions: Array<{ value: StatsSpecies; label: string }> = [
  { value: "all", label: "Toutes les espèces" },
  { value: "Chien", label: "Chien" },
  { value: "Chat", label: "Chat" },
  { value: "Cheval", label: "Cheval" },
  { value: "NAC", label: "NAC" },
  { value: "Petit ruminant", label: "Petit ruminant" },
];

export type StatsFilters = {
  period: StatsPeriod;
  /** Un mois (YYYY-MM) de la période affichée ; ignoré pour des dates au choix. */
  anchor: string;
  serviceId: string; // "all" ou l'id réel d'un Service
  species: StatsSpecies;
  place: StatsPlace;
  startDate: string; // utilisé seulement si period === "custom"
  endDate: string;
};

export type StatsSpeciesLabel = AnimalSpecies | "Autres espèces";
/** `rest` : la ligne « Autres… » qui réunit ce qui dépasse la liste. */
export type LabelledCount = { label: string; value: number; rest?: true };

/** Une colonne des graphiques sur douze mois. `shown` : le mois fait partie de la période affichée. */
export type StatsMonth = {
  id: string; // YYYY-MM
  shown: boolean;
  revenue: number;
  consultations: number;
  upcomingRevenue: number;
  upcoming: number;
  newClients: number;
  knownClients: number;
};

export type StatsData = {
  overview: {
    revenue: number;
    variationPct: number | null; // null si aucune donnée sur la période précédente
    previousRevenue: number;
    comparedTo: string; // « par rapport au 23 novembre »
    consultations: number;
    averagePrice: number | null;
    minutes: number;
  };
  months: StatsMonth[];
  appointments: { done: number; upcoming: number; cancelled: number; upcomingRevenue: number };
  /** Consultations par jour (0 = lundi) et par heure de début. */
  schedule: { days: number[]; hours: number[]; counts: number[][] };
  services: Array<{ label: string; consultations: number; revenue: number; minutes: number }>;
  places: Array<{ mode: "DOMICILE" | "CABINET"; consultations: number; revenue: number }>;
  zones: Array<{ label: string; consultations: number; revenue: number }>;
  clients: { seen: number; new: number; previousNew: number; returnDays: number | null; cities: LabelledCount[] };
  reminders: { sent: number; bookedAgain: number } | null; // null : module Relances fermé
  /** Pas revus depuis un an, sans rendez-vous à venir : ne dépend pas de la période. */
  overdue: { total: number; animals: Array<{ id: string; clientId: string; name: string; species: string; clientName: string; months: number }> };
  animals: {
    seen: number;
    species: Array<{ label: StatsSpeciesLabel; value: number; breeds: LabelledCount[] }>;
    ages: LabelledCount[];
    rhythm: Array<{ species: AnimalSpecies; days: number }>;
  };
};
