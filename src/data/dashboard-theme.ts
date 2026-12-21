import type { AnimalSpecies } from "@/data/species";

export type DashboardThemeMode = "light" | "dark" | "auto";

export type DisplayDensity = "compact" | "normal" | "comfortable";

// Nunito Sans retirée en décembre 2026 : ses formes rondes, en gras, donnaient
// un air enfantin à l'outil (retour de Loïc). Inter est la police par défaut.
export type FontChoice = "Inter" | "DM Sans" | "Manrope";

export const fontChoices: FontChoice[] = ["Inter", "DM Sans", "Manrope"];

export const fontFamilyVars: Record<FontChoice, string> = {
  Inter: "var(--font-inter)",
  "DM Sans": "var(--font-dm-sans)",
  Manrope: "var(--font-manrope)",
};

export type NavigationAssetKey =
  | "dashboard"
  | "agenda"
  | "clients"
  | "tournees"
  | "map"
  | "reminders"
  | "services"
  | "documents"
  | "stats"
  | "settings"
  | "admin"
  | "places";

export type DashboardDisplayOptions = {
  density: DisplayDensity;
  roundedCards: boolean;
  smoothAnimations: boolean;
  fontFamily: FontChoice;
  /**
   * Curseur en patte dans l'espace de travail. Éteint par défaut : remplacer
   * le curseur système est un parti pris fort pour un outil utilisé toute la
   * journée, et ce choix appartient au professionnel, pas au produit.
   */
  pawCursor: boolean;
  /** Traces de pattes au sol pendant le déplacement. Indépendante du curseur. */
  pawTrail: boolean;
  /** Couleur des pattes. Vide : elles suivent les couleurs du thème. */
  pawColor: string;
};

/**
 * Échelle des espacements (Tailwind : `--spacing`) pour « Taille des
 * éléments ». Marges, hauteurs de lignes et de boutons la suivent partout ;
 * le texte garde sa taille.
 */
export const densitySpacing: Record<DisplayDensity, string> = {
  compact: "0.2325rem",
  normal: "0.25rem",
  comfortable: "0.2675rem",
};

export const defaultDisplayOptions: DashboardDisplayOptions = {
  density: "normal",
  roundedCards: true,
  smoothAnimations: true,
  fontFamily: "Inter",
  pawCursor: false,
  pawTrail: false,
  pawColor: "",
};

/**
 * Palette complète de l'interface (fonds, surfaces, bordures, textes, états) —
 * définie en CSS dans src/app/globals.css ([data-palette]). Les couleurs
 * principale/secondaire/accent restent personnalisables par-dessus.
 */
export type ThemePalette = "1002pattes" | "prairie" | "bord-de-mer" | "bruyere" | "ardoise" | "sauge" | "rose-poudre" | "ciel" | "lilas";

export type DashboardThemeSettings = {
  mode: DashboardThemeMode;
  palette: ThemePalette;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  displayOptions: DashboardDisplayOptions;
  navigationAssets: Partial<Record<NavigationAssetKey, string>>;
  speciesColors: Partial<Record<AnimalSpecies, string>>;
};

type PresetColors = Pick<DashboardThemeSettings, "primaryColor" | "secondaryColor" | "accentColor">;

/**
 * Les thèmes du logiciel : ceux de la page de réservation, dans le même ordre.
 * Ces trois couleurs par mode reprennent --theme-primary, --theme-secondary et
 * --theme-accent de globals.css (vérifié par dashboard-themes.test.ts).
 */
export const DASHBOARD_THEMES: Array<{ id: ThemePalette; name: string; description: string; light: PresetColors; dark: PresetColors }> = [
  { id: "1002pattes", name: "1002 Pattes", description: "Terre cuite sur gris ardoise : net, et la couleur du logo ressort.",
    light: { primaryColor: "#A9531C", secondaryColor: "#3E4A56", accentColor: "#E7A64A" },
    dark: { primaryColor: "#E39A62", secondaryColor: "#C3CAD2", accentColor: "#E7A64A" } },
  { id: "prairie", name: "Prairie", description: "Vert des prés et touche de miel.",
    light: { primaryColor: "#2F6B4F", secondaryColor: "#355545", accentColor: "#EEBE58" },
    dark: { primaryColor: "#8AC7A7", secondaryColor: "#BDCCC3", accentColor: "#F0C05A" } },
  { id: "bord-de-mer", name: "Bord de mer", description: "Bleu marin et sable doré.",
    light: { primaryColor: "#2B5F86", secondaryColor: "#355067", accentColor: "#EFBD66" },
    dark: { primaryColor: "#88BEEA", secondaryColor: "#BDC9D4", accentColor: "#F4C26B" } },
  { id: "bruyere", name: "Bruyère", description: "Prune douce et abricot.",
    light: { primaryColor: "#7A4568", secondaryColor: "#604255", accentColor: "#F0A77C" },
    dark: { primaryColor: "#DEA2C8", secondaryColor: "#D1C2CB", accentColor: "#F0A77C" } },
  { id: "ardoise", name: "Ardoise", description: "Gris ardoise, le plus neutre.",
    light: { primaryColor: "#3D4852", secondaryColor: "#474E54", accentColor: "#E3B768" },
    dark: { primaryColor: "#A6BACD", secondaryColor: "#BDC9D4", accentColor: "#E3B768" } },
  { id: "sauge", name: "Sauge", description: "Vert profond, sauge et rose.",
    light: { primaryColor: "#2C4542", secondaryColor: "#42514F", accentColor: "#EB9FC0" },
    dark: { primaryColor: "#82C6BE", secondaryColor: "#BACCC9", accentColor: "#EB9FC0" } },
  { id: "rose-poudre", name: "Rose poudré", description: "Framboise et rose tendre.",
    light: { primaryColor: "#833A57", secondaryColor: "#64424D", accentColor: "#EE89BC" },
    dark: { primaryColor: "#EE9BB8", secondaryColor: "#D3C2C7", accentColor: "#EE89BC" } },
  { id: "ciel", name: "Ciel", description: "Bleu clair et reposant.",
    light: { primaryColor: "#3D6A97", secondaryColor: "#384F68", accentColor: "#DCC05C" },
    dark: { primaryColor: "#8CBCEE", secondaryColor: "#BEC9D4", accentColor: "#DCC05C" } },
  { id: "lilas", name: "Lilas", description: "Vert profond sur fond lilas.",
    light: { primaryColor: "#2C4542", secondaryColor: "#42514F", accentColor: "#EB9FC0" },
    dark: { primaryColor: "#C4A7F0", secondaryColor: "#C9C4D2", accentColor: "#EB9FC0" } },
];

export function dashboardTheme(palette: ThemePalette) {
  return DASHBOARD_THEMES.find((theme) => theme.id === palette) ?? DASHBOARD_THEMES[0];
}

export const defaultPalette: ThemePalette = "1002pattes";

export function presetForMode(mode: DashboardThemeMode, palette: ThemePalette = defaultPalette): DashboardThemeSettings {
  const colors = dashboardTheme(palette)[mode === "dark" ? "dark" : "light"];
  return { mode, palette, ...colors, displayOptions: defaultDisplayOptions, navigationAssets: {}, speciesColors: {} };
}

export const lightThemePreset = presetForMode("light");
export const darkThemePreset = presetForMode("dark");
export const defaultDashboardTheme = lightThemePreset;

const COLOR_KEYS = ["primaryColor", "secondaryColor", "accentColor"] as const;
type ColorKey = (typeof COLOR_KEYS)[number];

/** Cette couleur est-elle celle du thème (en clair ou en sombre), ou un choix fait à la main ? */
function isCustomColor(palette: ThemePalette, key: ColorKey, value: string): boolean {
  const { light, dark } = dashboardTheme(palette);
  return ![light[key], dark[key]].some((color) => color.toUpperCase() === value.toUpperCase());
}

export function hasCustomColors(theme: { palette: ThemePalette } & PresetColors): boolean {
  return COLOR_KEYS.some((key) => isCustomColor(theme.palette, key, theme[key]));
}

/** Les trois couleurs réellement affichées : celles du thème suivent le mode clair ou sombre, celles choisies à la main restent. */
export function resolvedColors(theme: { palette: ThemePalette } & PresetColors, dark: boolean): PresetColors {
  const preset = dashboardTheme(theme.palette)[dark ? "dark" : "light"];
  const pick = (key: ColorKey) => (isCustomColor(theme.palette, key, theme[key]) ? theme[key] : preset[key]);
  return { primaryColor: pick("primaryColor"), secondaryColor: pick("secondaryColor"), accentColor: pick("accentColor") };
}

/**
 * Variables à poser par-dessus la palette CSS : rien tant que le thème est
 * tel quel, seulement les couleurs changées à la main sinon. Les tons dérivés
 * (fond pastel, survol, élément actif) s'accordent alors à la nouvelle
 * couleur principale. En sombre, elle s'éclaircit pour rester lisible en
 * texte ; le bouton plein garde la couleur choisie.
 */
export function customColorVariables(theme: { palette: ThemePalette } & PresetColors, dark: boolean): Record<string, string> {
  const variables: Record<string, string> = {};
  if (isCustomColor(theme.palette, "secondaryColor", theme.secondaryColor)) variables["--theme-secondary"] = theme.secondaryColor;
  if (isCustomColor(theme.palette, "accentColor", theme.accentColor)) variables["--theme-accent"] = theme.accentColor;
  if (isCustomColor(theme.palette, "primaryColor", theme.primaryColor)) {
    const primary = dark ? `color-mix(in srgb, ${theme.primaryColor} 55%, white)` : theme.primaryColor;
    Object.assign(variables, {
      "--theme-primary": primary,
      "--theme-action": theme.primaryColor,
      "--theme-primary-hover": dark ? `color-mix(in srgb, ${theme.primaryColor} 40%, white)` : `color-mix(in srgb, ${theme.primaryColor} 84%, black)`,
      "--theme-brand": primary,
      "--theme-soft": "color-mix(in srgb, var(--theme-primary) 13%, var(--theme-surface))",
      "--theme-soft-strong": "color-mix(in srgb, var(--theme-primary) 22%, var(--theme-surface))",
      "--theme-border-strong": "color-mix(in srgb, var(--theme-primary) 40%, var(--theme-surface))",
      "--theme-sidebar-active-bg": "var(--theme-soft)",
      "--theme-sidebar-active-text": primary,
    });
  }
  return variables;
}

/**
 * Anciens thèmes retirés le 2026-12-21 (palette « classic » : Émeraude, Bleu
 * Océan, Violet Prune) : chacun passe au nouveau thème le plus proche. Une
 * couleur principale choisie à la main dans l'un d'eux est gardée.
 */
const RETIRED_THEMES: Record<string, ThemePalette> = {
  "#2F7A6E": "prairie", "#62C6B5": "prairie",
  "#3B82F6": "bord-de-mer",
  "#8B5CF6": "bruyere",
};

export function migrateRetiredTheme(value: { palette?: string; mode?: DashboardThemeMode; primaryColor?: string }): ({ palette: ThemePalette } & PresetColors) | null {
  if (value.palette !== "classic") return null;
  const primary = (value.primaryColor ?? "#2F7A6E").toUpperCase();
  const palette = RETIRED_THEMES[primary] ?? "prairie";
  const colors = dashboardTheme(palette)[value.mode === "dark" ? "dark" : "light"];
  return { palette, ...colors, ...(RETIRED_THEMES[primary] ? {} : { primaryColor: value.primaryColor! }) };
}

export function isThemePalette(value: unknown): value is ThemePalette {
  return DASHBOARD_THEMES.some((theme) => theme.id === value);
}
