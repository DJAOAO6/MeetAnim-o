/**
 * Préférences d'affichage de l'agenda, propres à chaque compte.
 *
 * Deux réglages indépendants, à ne pas confondre :
 * - l'**intervalle** (`slotMinutes`) découpe la grille en lignes ;
 * - la **densité** fixe la hauteur d'une ligne à l'écran.
 * Un rendez-vous garde toujours sa vraie durée : 45 min dans une grille
 * d'une heure occupent les trois quarts d'une ligne.
 *
 * Rien ici ne touche aux horaires d'ouverture ni aux rendez-vous : c'est de
 * l'affichage.
 */

/** Les intervalles proposés d'un appui ; tout autre se tape (demande de Loïc, 2026-12-24). */
export const SLOT_MINUTES = [15, 30, 45, 60] as const;
/** Bornes d'un intervalle tapé : en dessous, la journée n'en finit plus ; au-dessus, la grille ne dit plus rien. */
export const MIN_SLOT_MINUTES = 15;
export const MAX_SLOT_MINUTES = 120;
export const SLOT_MINUTES_STEP = 5;

export const DENSITIES = ["compact", "comfortable"] as const;
export type Density = (typeof DENSITIES)[number];

export const MIN_DAY_HOUR = 6;
export const MAX_DAY_HOUR = 23;

export type AgendaDisplay = {
  /** Durée d'une case, en minutes (15 à 120, par pas de 5). */
  slotMinutes: number;
  density: Density;
  /** Première heure affichée, entière (6 à 22). */
  dayStart: number;
  /** Dernière heure affichée, entière (7 à 23), toujours après dayStart. */
  dayEnd: number;
  showSaturday: boolean;
  showSunday: boolean;
  /** Faux : les périodes fermées restent affichées, mais atténuées. Les horaires ne changent pas. */
  showClosedZones: boolean;
};

export const DEFAULT_AGENDA_DISPLAY: AgendaDisplay = {
  slotMinutes: 30,
  density: "comfortable",
  dayStart: 8,
  dayEnd: 21,
  showSaturday: true,
  showSunday: true,
  showClosedZones: true,
};

/**
 * Hauteur d'une case, en pixels. Une case plus longue est un peu plus haute :
 * dans une grille d'une heure, un rendez-vous de 45 min doit encore montrer
 * son heure et son nom, sans que la grille au quart d'heure devienne
 * interminable.
 */
const ROW_HEIGHTS: Record<Density, Record<(typeof SLOT_MINUTES)[number], number>> = {
  // Normal : environ 96 px par heure (lot 2, demande de Loïc : « des cases
  // plus larges pour bien voir le rendez-vous »). Avant : 56 px à l'heure.
  comfortable: { 15: 28, 30: 48, 45: 72, 60: 96 },
  compact: { 15: 20, 30: 24, 45: 32, 60: 40 },
};

export function rowHeightFor(display: Pick<AgendaDisplay, "slotMinutes" | "density">): number {
  const heights = ROW_HEIGHTS[display.density];
  const minutes = display.slotMinutes;
  // Au-delà d'une heure : la hauteur de l'heure, au prorata.
  if (minutes >= 60) return Math.round((heights[60] * minutes) / 60);
  // Entre deux intervalles proposés : la hauteur entre les deux leurs.
  const upper = SLOT_MINUTES.find((step) => step >= minutes) ?? 60;
  const lower = [...SLOT_MINUTES].reverse().find((step) => step <= minutes) ?? 15;
  if (upper === lower) return heights[lower];
  return Math.round(heights[lower] + ((heights[upper] - heights[lower]) * (minutes - lower)) / (upper - lower));
}

export const SLOT_LABELS: Record<(typeof SLOT_MINUTES)[number], string> = { 15: "15 min", 30: "30 min", 45: "45 min", 60: "1 h" };

export function isSlotMinutes(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= MIN_SLOT_MINUTES && value <= MAX_SLOT_MINUTES && value % SLOT_MINUTES_STEP === 0;
}

/**
 * Cases dessinées : une par heure tant que l'intervalle y tombe juste (les
 * séparations se tracent dedans) ; sinon une par intervalle, comptée depuis
 * le début de la journée (45 min : 08:00, 08:45, 09:30…).
 */
export function gridCellMinutes(slotMinutes: number): number {
  return 60 % slotMinutes === 0 ? 60 : slotMinutes;
}

function isDensity(value: unknown): value is Density {
  return typeof value === "string" && (DENSITIES as readonly string[]).includes(value);
}

function hour(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= MIN_DAY_HOUR && value <= MAX_DAY_HOUR ? value : fallback;
}

/**
 * Ce qui vient du navigateur ou d'une ligne ancienne, ramené à des valeurs
 * valides : une valeur inconnue reprend celle par défaut, et une plage
 * horaire à l'envers est refusée plutôt que retournée.
 */
export function normalizeAgendaDisplay(raw: Partial<Record<keyof AgendaDisplay, unknown>> | null | undefined): AgendaDisplay {
  const input = raw ?? {};
  let dayStart = hour(input.dayStart, DEFAULT_AGENDA_DISPLAY.dayStart);
  let dayEnd = hour(input.dayEnd, DEFAULT_AGENDA_DISPLAY.dayEnd);
  if (dayStart >= dayEnd) {
    dayStart = DEFAULT_AGENDA_DISPLAY.dayStart;
    dayEnd = DEFAULT_AGENDA_DISPLAY.dayEnd;
  }
  return {
    slotMinutes: isSlotMinutes(input.slotMinutes) ? input.slotMinutes : DEFAULT_AGENDA_DISPLAY.slotMinutes,
    density: isDensity(input.density) ? input.density : DEFAULT_AGENDA_DISPLAY.density,
    dayStart,
    dayEnd,
    showSaturday: typeof input.showSaturday === "boolean" ? input.showSaturday : true,
    showSunday: typeof input.showSunday === "boolean" ? input.showSunday : true,
    showClosedZones: typeof input.showClosedZones === "boolean" ? input.showClosedZones : true,
  };
}

/** Vrai si le jour de la semaine (0 = dimanche) est affiché. */
export function isWeekdayShown(weekday: number, display: Pick<AgendaDisplay, "showSaturday" | "showSunday">): boolean {
  if (weekday === 6) return display.showSaturday;
  if (weekday === 0) return display.showSunday;
  return true;
}

/**
 * Rendez-vous hors de la plage choisie : la grille ne s'élargit pas pour
 * eux (9 h – 21 h, c'est 9 h – 21 h). Ils sont signalés en haut ou en bas de
 * leur colonne, et un clic les ouvre.
 */
export function eventsOutsideRange<T extends { start: number; end: number }>(display: Pick<AgendaDisplay, "dayStart" | "dayEnd">, events: T[]): { before: T[]; after: T[] } {
  return {
    before: events.filter((event) => event.end <= display.dayStart * 60),
    after: events.filter((event) => event.start >= display.dayEnd * 60),
  };
}

/** Pixels par minute : la hauteur d'une case répartie sur sa durée. */
export function pixelsPerMinute(display: Pick<AgendaDisplay, "slotMinutes" | "density">): number {
  return rowHeightFor(display) / display.slotMinutes;
}

/**
 * Position d'un rendez-vous dans sa colonne, à sa vraie durée :
 * top = (début − début de journée) / intervalle × hauteur de ligne,
 * height = durée / intervalle × hauteur de ligne.
 */
export function eventGeometry(startMinutes: number, duration: number, startHour: number, pxPerMinute: number): { top: number; height: number } {
  return { top: (startMinutes - startHour * 60) * pxPerMinute, height: duration * pxPerMinute };
}
