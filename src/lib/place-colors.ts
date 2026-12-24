/**
 * Couleurs des lieux de rendez-vous (au cabinet, à domicile, en secteur),
 * choisies par chaque compte dans « Affichage de l'agenda ».
 *
 * `null` = la couleur d'origine : celle du thème, qui s'éclaircit d'elle-même
 * en mode sombre. Les teintes dérivées (fond pastel, texte) sont calculées
 * dans globals.css à partir de --place-*.
 */
export const PLACE_KEYS = ["cabinet", "home", "sector"] as const;
export type PlaceKey = (typeof PLACE_KEYS)[number];
export type PlaceColors = Record<PlaceKey, string | null>;

export const ORIGINAL_PLACE_COLORS: PlaceColors = { cabinet: null, home: null, sector: null };

/** La pastille qui correspond à la couleur d'origine de chaque lieu. */
export const ORIGINAL_SWATCH: Record<PlaceKey, string> = { cabinet: "#c86a2b", home: "#4c8190", sector: "#8067b0" };

export const PLACE_LABELS: Record<PlaceKey, string> = { cabinet: "Au cabinet", home: "À domicile", sector: "En secteur" };

export const PLACE_SWATCHES: Array<{ value: string; name: string }> = [
  { value: "#c86a2b", name: "Terre cuite" },
  { value: "#c0453a", name: "Rouge" },
  { value: "#c2557f", name: "Rose" },
  { value: "#8067b0", name: "Violet" },
  { value: "#4a63b8", name: "Bleu" },
  { value: "#4c8190", name: "Bleu canard" },
  { value: "#2f8a72", name: "Vert d’eau" },
  { value: "#5d8a3a", name: "Vert" },
  { value: "#7a6a58", name: "Brun" },
  { value: "#5b6672", name: "Ardoise" },
];

/** Une couleur « #rrggbb », ou rien : jamais autre chose dans une feuille de style. */
function cleanColor(value: unknown, key: PlaceKey): string | null {
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) return null;
  const color = value.toLowerCase();
  return color === ORIGINAL_SWATCH[key] ? null : color;
}

export function normalizePlaceColors(raw: Partial<Record<PlaceKey, unknown>> | null | undefined): PlaceColors {
  return { cabinet: cleanColor(raw?.cabinet, "cabinet"), home: cleanColor(raw?.home, "home"), sector: cleanColor(raw?.sector, "sector") };
}

/** Couleur par prestation, par identifiant. Une prestation absente garde la couleur du lieu. */
export type ServiceColors = Record<string, string>;

/** Ne garde que des couleurs « #rrggbb », et que les prestations de `allowed` quand la liste est donnée. */
export function normalizeServiceColors(raw: unknown, allowed?: readonly string[]): ServiceColors {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string" && /^#[0-9a-f]{6}$/i.test(entry[1]) && (!allowed || allowed.includes(entry[0])))
    .map(([id, color]) => [id, color.toLowerCase()]));
}

/** Aplat de l'agenda pour une couleur choisie : assez foncé pour le texte blanc (4,5:1). */
export function solidColor(color: string): string {
  return `color-mix(in srgb, ${color} ${placeSolidShare(color)}%, black)`;
}

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)) as Rgb;
const mix = (color: Rgb, share: number, other: Rgb): Rgb => color.map((part, index) => part * share + other[index] * (1 - share)) as Rgb;

function luminance(color: Rgb): number {
  const [red, green, blue] = color.map((part) => {
    const value = part / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: Rgb, second: Rgb): number {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Fond de carte et couleur du texte des neuf thèmes, en clair puis en sombre
 * (globals.css : --theme-surface, --theme-heading ; l'accord est vérifié par
 * tests-unit/dashboard-themes.test.ts).
 */
export const THEME_CARDS: Array<[surface: string, ink: string]> = [
  ["#ffffff", "#1f2933"],
  ["#1d2228", "#f3f5f7"],
  ["#ffffff", "#212b25"],
  ["#1a241f", "#f2f6f4"],
  ["#ffffff", "#212930"],
  ["#1a232a", "#f2f6f9"],
  ["#ffffff", "#30232a"],
  ["#281e24", "#f8f4f6"],
  ["#ffffff", "#242425"],
  ["#1f2225", "#f4f5f7"],
  ["#ffffff", "#212322"],
  ["#1e2322", "#f3f5f5"],
  ["#ffffff", "#322126"],
  ["#2a1e22", "#f9f3f5"],
  ["#ffffff", "#242b33"],
  ["#1b222b", "#f2f5f9"],
  ["#ffffff", "#212322"],
  ["#231f2a", "#f6f4f8"],
];
const THEMES = THEME_CARDS.map(([surface, ink]) => ({ surface: rgb(surface), ink: rgb(ink) }));

/** Contraste le plus faible, tous thèmes, du texte posé sur le fond pastel. */
export function worstPlaceContrast(color: string, inkShare: number): number {
  const source = rgb(color);
  return Math.min(...THEMES.map(({ surface, ink }) => contrast(mix(source, inkShare / 100, ink), mix(source, 0.15, surface))));
}

/**
 * Part de la couleur dans le texte de la carte : 52 % en général, moins pour
 * une couleur très claire ou très foncée, afin que le nom et l'heure restent
 * lisibles (4,5:1) en clair comme en sombre, quelle que soit la couleur.
 */
export function placeInkShare(color: string): number {
  for (let share = 52; share > 0; share -= 4) if (worstPlaceContrast(color, share) >= 4.6) return share;
  return 0;
}

/**
 * Part de la couleur dans l'aplat plein de l'agenda au doigt : assez de noir
 * pour que le texte blanc y garde 4,5:1. Une couleur foncée reste telle quelle.
 */
export function placeSolidShare(color: string): number {
  for (let share = 100; share > 0; share -= 2) if (solidContrast(color, share) >= 4.6) return share;
  return 0;
}

/** Contraste du blanc sur la couleur assombrie. */
export function solidContrast(color: string, share: number): number {
  return contrast(mix(rgb(color), share / 100, [0, 0, 0]), [255, 255, 255]);
}

/** Variables CSS à poser sur la surface de thème ; rien pour une couleur d'origine. */
export function placeColorVariables(colors: PlaceColors): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const key of PLACE_KEYS) {
    const color = colors[key];
    if (!color) continue;
    variables[`--place-${key}`] = color;
    variables[`--place-${key}-ink`] = `${placeInkShare(color)}%`;
    variables[`--place-${key}-shade`] = `${placeSolidShare(color)}%`;
  }
  return variables;
}
