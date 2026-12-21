/**
 * Configuration de la page publique de réservation : ce que le
 * professionnel compose depuis l'éditeur.
 *
 * Volontairement une configuration structurée, jamais du HTML enregistré en
 * base. Une page décrite par des sections typées reste responsive quoi que
 * fasse l'utilisateur, se rend avec les composants existants (donc le même
 * parcours de réservation, la même accessibilité), et peut évoluer sans
 * migration : une section inconnue est ignorée, une section nouvelle
 * apparaît avec ses réglages par défaut.
 *
 * Deux versions coexistent sur BusinessProfile : le brouillon, que
 * l'éditeur enregistre librement, et la version publiée, seule lue par la
 * page publique. Tant que rien n'est publié, les visiteurs ne voient pas les
 * essais en cours.
 */

/**
 * Les sections correspondent une à une à ce que la page publique sait déjà
 * afficher — pas d'invention : moyens de paiement et réseaux sociaux restent
 * des lignes d'« Infos pratiques », pilotées par les cases d'affichage du
 * profil public, et n'ont donc pas de section propre.
 */
export type PublicSectionId =
  | "header"
  | "services"
  | "about"
  | "practical"
  | "address"
  | "hours";

export type SectionTone = "surface" | "soft" | "transparent";

export type PublicSection = {
  id: PublicSectionId;
  visible: boolean;
  /** Titre affiché, vide = celui d'origine. Jamais du HTML : du texte. */
  title?: string;
  tone: SectionTone;
};

export type PublicPageDensity = "compact" | "normal" | "spacious";
export type PublicPageFont = "inter" | "system" | "serif";
export type ButtonShape = "rounded" | "pill" | "square";

/**
 * Thèmes prêts à l'emploi de la page de réservation (décision de Loïc du
 * 15 décembre 2026). Chacun fixe les trois couleurs réglables (principale,
 * soleil, fond) et les couleurs dérivées : teinte des blocs, filets, titres,
 * et le décor de la bannière (ciel, deux collines, animaux). La colline de
 * devant prend toujours la couleur principale. Cartes et texte restent les
 * mêmes partout : le parcours de réservation garde son aspect.
 */
export const THEME_PRESETS = [
  { id: "1002-pattes", name: "1002 Pattes", primary: "#a9531c", accent: "#e7a64a", background: "#faf5ed", tint: "#f5ebe0", line: "#f1e3d5", ink: "#3a261a", sky: "#f6e6d2", hill1: "#e9c8a8", hill2: "#d39d6d", animals: "#3d2313" },
  { id: "prairie", name: "Prairie", primary: "#2f6b4f", accent: "#f0c05a", background: "#f3f6f0", tint: "#e3ebe3", line: "#dde7de", ink: "#212b25", sky: "#dbe7d7", hill1: "#b6cdad", hill2: "#7ba47c", animals: "#22281f" },
  { id: "bord-de-mer", name: "Bord de mer", primary: "#2b5f86", accent: "#f4c26b", background: "#f1f6f9", tint: "#e1eaef", line: "#dbe5ec", ink: "#212930", sky: "#d5e4ed", hill1: "#abc6d6", hill2: "#709cb6", animals: "#21252b" },
  { id: "bruyere", name: "Bruyère", primary: "#7a4568", accent: "#f0a77c", background: "#f8f3f7", tint: "#eee5eb", line: "#eae0e7", ink: "#30232a", sky: "#ebdbe4", hill1: "#d2b4c6", hill2: "#ae809c", animals: "#322024" },
  { id: "ardoise", name: "Ardoise", primary: "#3d4852", accent: "#e3b768", background: "#f3f4f3", tint: "#e4e6e6", line: "#dfe0e1", ink: "#242425", sky: "#dddfdf", hill1: "#bbc0c3", hill2: "#878f95", animals: "#25201f" },
  { id: "sauge", name: "Sauge", primary: "#2c4542", accent: "#ffd8eb", background: "#faf7ee", tint: "#d1e0cb", line: "#dfe0d8", ink: "#212322", sky: "#f0e9c8", hill1: "#d1e0cb", hill2: "#567575", animals: "#24302d" },
  { id: "rose-poudre", name: "Rose poudré", primary: "#833a57", accent: "#faf7ee", background: "#fcf2f5", tint: "#ffd8eb", line: "#ecdae0", ink: "#322126", sky: "#ffd8eb", hill1: "#fce1cf", hill2: "#ee89bc", animals: "#5e2a40" },
  { id: "ciel", name: "Ciel", primary: "#3d6a97", accent: "#f0e9c8", background: "#edf4fa", tint: "#edf4fa", line: "#d6e2ed", ink: "#242b33", sky: "#d3e3f2", hill1: "#cbe8df", hill2: "#d1e0cb", animals: "#24302d" },
  { id: "lilas", name: "Lilas", primary: "#2c4542", accent: "#ffd8eb", background: "#f8f4fb", tint: "#e7ddf0", line: "#dddde3", ink: "#212322", sky: "#e7ddf0", hill1: "#d3e3f2", hill2: "#cbe8df", animals: "#24302d" },
] as const;

export type ThemePreset = (typeof THEME_PRESETS)[number];
export type ThemePresetId = ThemePreset["id"];
export const DEFAULT_THEME_PRESET: ThemePresetId = "1002-pattes";

export function themePreset(id: string): ThemePreset | undefined {
  return THEME_PRESETS.find((preset) => preset.id === id);
}

/** Les mêmes partout : le parcours garde son aspect. */
const PRESET_SURFACE = "#ffffff";
const PRESET_TEXT = "#1f2933";

export type PublicPageTheme = {
  /** Thème choisi dans le catalogue, ou « custom » dès qu'une couleur est retouchée à la main. */
  preset: ThemePresetId | "custom";
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  font: PublicPageFont;
  density: PublicPageDensity;
  buttonShape: ButtonShape;
  /** Image de couverture assombrie pour que le texte posé dessus reste lisible. */
  coverOverlay: number;
  /**
   * Curseur en patte sur la page de réservation. Éteint par défaut, et réglé
   * ici seulement : un visiteur ne choisit pas l'habillage de la page, c'est
   * le professionnel qui décide de l'allure de la sienne.
   */
  pawCursor: boolean;
  /** Traces de pattes au sol pendant le déplacement. Indépendante du curseur. */
  pawTrail: boolean;
  /** Couleur des pattes. Vide : elles suivent les couleurs de la page. */
  pawColor: string;
};

export type PublicPageConfig = {
  version: 1;
  theme: PublicPageTheme;
  sections: PublicSection[];
};

export type PublicSectionDefinition = {
  id: PublicSectionId;
  label: string;
  description: string;
  /** Une section verrouillée reste déplaçable mais ne peut pas être masquée. */
  alwaysVisible?: boolean;
};

export const PUBLIC_SECTIONS: PublicSectionDefinition[] = [
  { id: "header", label: "En-tête", description: "Couverture, logo, nom et phrase d'accroche.", alwaysVisible: true },
  { id: "services", label: "Prestations et réservation", description: "Le parcours de prise de rendez-vous.", alwaysVisible: true },
  { id: "about", label: "À propos", description: "Votre présentation détaillée, sous le parcours." },
  { id: "address", label: "Adresse du cabinet", description: "Carte du quartier, adresse, accès, stationnement, accessibilité." },
  { id: "hours", label: "Horaires", description: "Vos horaires d'ouverture." },
  // Après la carte et les jours (demande de Loïc, 2026-12-21) : on cherche d'abord où et quand.
  { id: "practical", label: "Infos pratiques", description: "Paiements acceptés, secteur, site web, numéro RNA." },
];

export const DEFAULT_PUBLIC_THEME: PublicPageTheme = {
  preset: DEFAULT_THEME_PRESET,
  primaryColor: "#a9531c",
  accentColor: "#e7a64a",
  // Fond crème par défaut (décision du 2026-12-15), au lieu du gris #f2f3f4.
  backgroundColor: "#faf5ed",
  surfaceColor: PRESET_SURFACE,
  textColor: PRESET_TEXT,
  // Style sobre (décision du 2026-12-07) : Inter, comme l'espace professionnel.
  font: "inter",
  density: "normal",
  buttonShape: "rounded",
  coverOverlay: 35,
  pawCursor: false,
  pawTrail: false,
  pawColor: "",
};

export const DEFAULT_PUBLIC_SECTIONS: PublicSection[] = PUBLIC_SECTIONS.map((section) => ({
  id: section.id,
  visible: true,
  tone: "surface",
}));

export const DEFAULT_PUBLIC_PAGE: PublicPageConfig = {
  version: 1,
  theme: DEFAULT_PUBLIC_THEME,
  sections: DEFAULT_PUBLIC_SECTIONS,
};

export function sectionDefinition(id: PublicSectionId): PublicSectionDefinition | undefined {
  return PUBLIC_SECTIONS.find((section) => section.id === id);
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Anciennes couleurs par défaut (crème et brun, avant l'ardoise de décembre
 * 2026). L'éditeur les enregistrait telles quelles dans chaque page publiée :
 * reprises à la lecture, elles suivent la nouvelle palette. Une couleur
 * choisie par le professionnel, elle, n'est jamais touchée.
 */
const LEGACY_DEFAULTS: Record<string, string> = {
  "#f6f1eb": DEFAULT_PUBLIC_THEME.backgroundColor,
  "#fffdfb": DEFAULT_PUBLIC_THEME.surfaceColor,
  "#4a2412": DEFAULT_PUBLIC_THEME.textColor,
  // Le gris de décembre 2026, avant le crème : l'éditeur l'enregistrait tel
  // quel dans chaque page publiée.
  "#f2f3f4": DEFAULT_PUBLIC_THEME.backgroundColor,
};

function currentDefault(color: string): string {
  return LEGACY_DEFAULTS[color] ?? color;
}

function safeColor(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX.test(value.trim()) ? value.trim().toLowerCase() : fallback;
}

function safeOption<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

const COLOR_KEYS = ["primaryColor", "accentColor", "backgroundColor", "surfaceColor", "textColor"] as const;

/** Les couleurs d'un thème du catalogue, telles que l'éditeur les règle. */
export function presetColors(preset: ThemePreset): Pick<PublicPageTheme, "preset" | (typeof COLOR_KEYS)[number]> {
  return { preset: preset.id, primaryColor: preset.primary, accentColor: preset.accent, backgroundColor: preset.background, surfaceColor: PRESET_SURFACE, textColor: PRESET_TEXT };
}

/**
 * Thème et couleurs d'une configuration enregistrée. Un thème connu du
 * catalogue fait foi : ses couleurs viennent du catalogue, pas du JSON. Sans
 * thème (configurations antérieures) ou avec un identifiant inconnu : celui
 * de 1002 Pattes si les couleurs, une fois les anciens défauts repris, sont
 * celles par défaut ; sinon « custom », couleurs intactes.
 */
function themeColorsOf(rawTheme: Partial<PublicPageTheme>): Pick<PublicPageTheme, "preset" | (typeof COLOR_KEYS)[number]> {
  const known = typeof rawTheme.preset === "string" ? themePreset(rawTheme.preset) : undefined;
  if (known) return presetColors(known);
  const colors = {
    primaryColor: safeColor(rawTheme.primaryColor, DEFAULT_PUBLIC_THEME.primaryColor),
    accentColor: safeColor(rawTheme.accentColor, DEFAULT_PUBLIC_THEME.accentColor),
    backgroundColor: currentDefault(safeColor(rawTheme.backgroundColor, DEFAULT_PUBLIC_THEME.backgroundColor)),
    surfaceColor: currentDefault(safeColor(rawTheme.surfaceColor, DEFAULT_PUBLIC_THEME.surfaceColor)),
    textColor: currentDefault(safeColor(rawTheme.textColor, DEFAULT_PUBLIC_THEME.textColor)),
  };
  if (rawTheme.preset === "custom") return { preset: "custom", ...colors };
  const isDefault = COLOR_KEYS.every((key) => colors[key] === DEFAULT_PUBLIC_THEME[key]);
  return { preset: isDefault ? DEFAULT_THEME_PRESET : "custom", ...colors };
}

/**
 * Relit une configuration sans lui faire confiance : elle vient du
 * navigateur (enregistrement) ou d'une version antérieure du catalogue
 * (lecture). Couleurs vérifiées une à une, options ramenées à une valeur
 * connue, sections inconnues écartées et sections manquantes ajoutées.
 */
export function normalizePublicPage(raw: unknown): PublicPageConfig {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<PublicPageConfig>;
  const rawTheme = (typeof source.theme === "object" && source.theme !== null ? source.theme : {}) as Partial<PublicPageTheme>;

  const theme: PublicPageTheme = {
    ...themeColorsOf(rawTheme),
    // « nunito », l'ancien choix par défaut, devient Inter.
    font: safeOption(rawTheme.font, ["inter", "system", "serif"], DEFAULT_PUBLIC_THEME.font),
    density: safeOption(rawTheme.density, ["compact", "normal", "spacious"], DEFAULT_PUBLIC_THEME.density),
    buttonShape: safeOption(rawTheme.buttonShape, ["rounded", "pill", "square"], DEFAULT_PUBLIC_THEME.buttonShape),
    coverOverlay: typeof rawTheme.coverOverlay === "number" ? Math.min(80, Math.max(0, Math.round(rawTheme.coverOverlay))) : DEFAULT_PUBLIC_THEME.coverOverlay,
    // Absent des configurations enregistrées avant ce réglage : éteint.
    pawCursor: rawTheme.pawCursor === true,
    pawTrail: rawTheme.pawTrail === true,
    pawColor: typeof rawTheme.pawColor === "string" ? rawTheme.pawColor : "",
  };

  const entries = Array.isArray(source.sections) ? source.sections : [];
  const seen = new Set<PublicSectionId>();
  const sections: PublicSection[] = [];

  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, visible, title, tone } = entry as Partial<PublicSection>;
    const definition = typeof id === "string" ? sectionDefinition(id as PublicSectionId) : undefined;
    if (!definition || seen.has(definition.id)) continue;
    seen.add(definition.id);
    sections.push({
      id: definition.id,
      // Le parcours de réservation et l'en-tête ne peuvent pas disparaître :
      // une page de réservation sans réservation n'a plus d'objet.
      visible: definition.alwaysVisible ? true : visible !== false,
      title: typeof title === "string" && title.trim() ? title.trim().slice(0, 80) : undefined,
      tone: safeOption(tone, ["surface", "soft", "transparent"], "surface"),
    });
  }

  for (const definition of PUBLIC_SECTIONS) {
    if (seen.has(definition.id)) continue;
    sections.push({ id: definition.id, visible: true, tone: "surface" });
  }

  return { version: 1, theme, sections };
}

/** Espacements réels dérivés de la densité choisie, en classes Tailwind. */
export const densitySpacing: Record<PublicPageDensity, { section: string; gap: string }> = {
  compact: { section: "py-4", gap: "gap-3" },
  normal: { section: "py-6", gap: "gap-4" },
  spacious: { section: "py-10", gap: "gap-6" },
};

export const buttonRadius: Record<ButtonShape, string> = {
  rounded: "8px",
  pill: "999px",
  square: "4px",
};

export const fontStacks: Record<PublicPageFont, string> = {
  inter: "var(--font-inter), system-ui, sans-serif",
  system: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  serif: "'Iowan Old Style', 'Palatino Linotype', Georgia, serif",
};

/**
 * Mélange de deux couleurs #rrggbb : `share` de `color`, le reste de `base`.
 * Une vraie valeur, pas un color-mix() : l'aperçu, les e-mails et les tests
 * lisent la même couleur que la page.
 */
export function mixHex(color: string, base: string, share: number): string {
  const channel = (hex: string, index: number) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
  return `#${[0, 1, 2]
    .map((index) => Math.round(channel(color, index) * share + channel(base, index) * (1 - share)).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** Contraste WCAG entre deux couleurs #rrggbb (de 1 à 21). */
export function contrastRatio(first: string, second: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [0, 1, 2].map((index) => {
      const value = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

export type ThemeDerivedColors = { tint: string; line: string; ink: string; sky: string; hill1: string; hill2: string; animals: string };

/**
 * Couleurs dérivées d'un thème : celles du catalogue pour un thème prêt à
 * l'emploi, calculées à partir de la couleur principale et du fond pour un
 * thème personnalisé. Seule source : la page, son aperçu et les e-mails.
 */
export function themeDerivedColors(theme: Pick<PublicPageTheme, "preset" | "primaryColor" | "backgroundColor">): ThemeDerivedColors {
  const preset = theme.preset === "custom" ? undefined : themePreset(theme.preset);
  if (preset) return { tint: preset.tint, line: preset.line, ink: preset.ink, sky: preset.sky, hill1: preset.hill1, hill2: preset.hill2, animals: preset.animals };
  const primary = theme.primaryColor;
  const background = theme.backgroundColor;
  return {
    tint: mixHex(primary, background, 0.08),
    line: mixHex(primary, background, 0.13),
    ink: mixHex(primary, "#1e1b1a", 0.2),
    sky: mixHex(primary, background, 0.12),
    hill1: mixHex(primary, background, 0.24),
    hill2: mixHex(primary, background, 0.45),
    animals: mixHex(primary, "#1e1511", 0.22),
  };
}

/**
 * Le thème de la page publique, traduit en variables CSS que les composants
 * de réservation lisent déjà. Une seule source pour la vraie page et pour
 * l'aperçu de l'éditeur : ce qu'on voit dans l'éditeur est ce qui sera publié.
 */
export function publicThemeStyle(theme: PublicPageTheme): Record<string, string> {
  const derived = themeDerivedColors(theme);
  return {
    "--booking-tint": derived.tint,
    "--booking-line": derived.line,
    "--booking-ink": derived.ink,
    "--cover-sky": derived.sky,
    "--cover-hill-1": derived.hill1,
    "--cover-hill-2": derived.hill2,
    "--cover-animals": derived.animals,
    "--theme-primary": theme.primaryColor,
    "--theme-primary-hover": theme.primaryColor,
    "--theme-brand": theme.primaryColor,
    "--theme-accent": theme.accentColor,
    "--theme-background": theme.backgroundColor,
    "--theme-surface": theme.surfaceColor,
    "--theme-surface-alt": theme.backgroundColor,
    "--theme-text": theme.textColor,
    "--theme-heading": theme.textColor,
    "--theme-card-radius": buttonRadius[theme.buttonShape],
    fontFamily: fontStacks[theme.font],
  };
}
