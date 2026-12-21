"use client";

import { PawCursor } from "@/components/ui/paw-cursor";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  defaultDashboardTheme,
  defaultDisplayOptions,
  defaultPalette,
  densitySpacing,
  fontChoices,
  fontFamilyVars,
  presetForMode,
  type DashboardDisplayOptions,
  type DashboardThemeMode,
  type DashboardThemeSettings,
  type NavigationAssetKey,
  type ThemePalette,
} from "@/data/dashboard-theme";
import type { AnimalSpecies } from "@/data/species";
import { savePlaceColorsAction } from "@/lib/agenda-preferences-actions";
import { notify } from "@/lib/notify";
import { ORIGINAL_PLACE_COLORS, placeColorVariables, type PlaceColors } from "@/lib/place-colors";

// v2 : arrivée des palettes complètes (1002 Pattes par défaut). Les réglages
// v1 ne sont repris que pour ce qui ne dépend pas des couleurs (options
// d'affichage, icônes de navigation, couleurs d'espèces) : leurs couleurs
// principales datent de l'ancien thème Émeraude et donneraient un rendu
// incohérent mélangé à la nouvelle palette.
const storageKey = "1002pattes-dashboard-theme-v2";
const legacyStorageKey = "animeo-dashboard-theme-v1";

type DashboardThemeContextValue = {
  theme: DashboardThemeSettings;
  effectiveMode: "light" | "dark";
  updateTheme: (patch: Partial<Omit<DashboardThemeSettings, "navigationAssets" | "speciesColors">>) => void;
  applyPreset: (mode: DashboardThemeMode, palette?: ThemePalette) => void;
  resetTheme: () => void;
  setNavigationAsset: (key: NavigationAssetKey, value: string | null) => void;
  resetNavigationAssets: () => void;
  setSpeciesColor: (species: AnimalSpecies, value: string | null) => void;
  resetSpeciesColors: () => void;
};

const DashboardThemeContext = createContext<DashboardThemeContextValue | null>(null);

/**
 * Couleurs des lieux de rendez-vous. Contrairement au thème (gardé dans le
 * navigateur), elles sont enregistrées avec le compte : le téléphone et
 * l'ordinateur montrent les mêmes.
 */
type PlaceColorsContextValue = { placeColors: PlaceColors; changePlaceColors: (next: PlaceColors) => void };
const PlaceColorsContext = createContext<PlaceColorsContextValue>({ placeColors: ORIGINAL_PLACE_COLORS, changePlaceColors: () => {} });

function usePlaceColorsState(initial: PlaceColors): PlaceColorsContextValue {
  const [placeColors, setPlaceColors] = useState(initial);
  const saved = useRef(initial);
  const timer = useRef<number | undefined>(undefined);
  const changePlaceColors = useCallback((next: PlaceColors) => {
    setPlaceColors(next);
    // Le choix libre glisse d'une teinte à l'autre : seule la dernière part au serveur.
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const result = await savePlaceColorsAction(next).catch(() => ({ ok: false }));
      if (result.ok) {
        saved.current = next;
        return;
      }
      setPlaceColors(saved.current);
      notify.error("La couleur n’a pas pu être enregistrée. Réessayez dans un instant.");
    }, 300);
  }, []);
  return useMemo(() => ({ placeColors, changePlaceColors }), [placeColors, changePlaceColors]);
}

// Couleurs secondaires de la palette 1002 Pattes d'avant l'ardoise (décembre
// 2026). Enregistrées telles quelles dans le navigateur par quiconque a
// ouvert la personnalisation : sans cette reprise, un brun resterait posé
// sur la nouvelle palette froide.
const legacySecondaryColors = new Set(["#7A4A2A", "#D9B08C"]);

/**
 * Une police qui n'est plus proposée (Nunito Sans, retirée en décembre 2026)
 * revient à la police par défaut plutôt que de laisser l'ancienne en place.
 */
function normalizeDisplayOptions(value: Partial<DashboardDisplayOptions> | undefined): DashboardDisplayOptions {
  const options = { ...defaultDisplayOptions, ...(value ?? {}) };
  return fontChoices.includes(options.fontFamily) ? options : { ...options, fontFamily: defaultDisplayOptions.fontFamily };
}

function normalizeTheme(value: Partial<DashboardThemeSettings>): DashboardThemeSettings {
  const palette: ThemePalette = value.palette === "classic" ? "classic" : defaultPalette;
  const preset = presetForMode(value.mode === "dark" ? "dark" : "light", palette);
  const secondaryColor = palette === "1002pattes" && legacySecondaryColors.has((value.secondaryColor ?? "").toUpperCase())
    ? preset.secondaryColor
    : value.secondaryColor;

  return {
    ...preset,
    ...value,
    ...(secondaryColor ? { secondaryColor } : {}),
    palette,
    displayOptions: normalizeDisplayOptions(value.displayOptions),
    navigationAssets: value.navigationAssets ?? {},
    speciesColors: value.speciesColors ?? {},
  };
}

function persistTheme(theme: DashboardThemeSettings) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(theme));
  } catch {
    // Le thème reste utilisable pour la session si le stockage local est indisponible.
  }
}

export function DashboardThemeProvider({ children, placeColors: initialPlaceColors = ORIGINAL_PLACE_COLORS }: { children: ReactNode; placeColors?: PlaceColors }) {
  const places = usePlaceColorsState(initialPlaceColors);
  const [theme, setTheme] = useState<DashboardThemeSettings>(defaultDashboardTheme);
  const [systemPrefersDark, setSystemPrefersDark] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  useEffect(() => {
    let cancelled = false;
    try {
      const savedTheme = window.localStorage.getItem(storageKey);
      const legacyTheme = savedTheme ? null : window.localStorage.getItem(legacyStorageKey);
      const source = savedTheme
        ? (JSON.parse(savedTheme) as Partial<DashboardThemeSettings>)
        : legacyTheme
          ? (({ mode, displayOptions, navigationAssets, speciesColors }: Partial<DashboardThemeSettings>) => ({ mode, displayOptions, navigationAssets, speciesColors }))(JSON.parse(legacyTheme) as Partial<DashboardThemeSettings>)
          : null;
      if (source) {
        const normalizedTheme = normalizeTheme(source);
        queueMicrotask(() => {
          if (!cancelled) setTheme(normalizedTheme);
        });
      }
    } catch {
      // Une valeur invalide restaure simplement le thème 1002 Pattes par défaut.
    }

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    function handleChange(event: MediaQueryListEvent) {
      setSystemPrefersDark(event.matches);
    }
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);

  const value = useMemo<DashboardThemeContextValue>(() => {
    const effectiveMode: "light" | "dark" = theme.mode === "auto" ? (systemPrefersDark ? "dark" : "light") : theme.mode;

    return {
      theme,
      effectiveMode,
      updateTheme: (patch) => {
        setTheme((current) => {
          const next = normalizeTheme({ ...current, ...patch, displayOptions: { ...current.displayOptions, ...patch.displayOptions } });
          persistTheme(next);
          return next;
        });
      },
      applyPreset: (mode, palette) => {
        setTheme((current) => {
          const next = { ...presetForMode(mode, palette ?? current.palette), mode, displayOptions: current.displayOptions, navigationAssets: current.navigationAssets, speciesColors: current.speciesColors };
          persistTheme(next);
          return next;
        });
      },
      resetTheme: () => {
        setTheme((current) => {
          const next = { ...defaultDashboardTheme, navigationAssets: current.navigationAssets, speciesColors: current.speciesColors };
          persistTheme(next);
          return next;
        });
      },
      setNavigationAsset: (key, asset) => {
        setTheme((current) => {
          const navigationAssets = { ...current.navigationAssets };
          if (asset) navigationAssets[key] = asset;
          else delete navigationAssets[key];
          const next = { ...current, navigationAssets };
          persistTheme(next);
          return next;
        });
      },
      resetNavigationAssets: () => {
        setTheme((current) => {
          const next = { ...current, navigationAssets: {} };
          persistTheme(next);
          return next;
        });
      },
      setSpeciesColor: (species, color) => {
        setTheme((current) => {
          const speciesColors = { ...current.speciesColors };
          if (color) speciesColors[species] = color;
          else delete speciesColors[species];
          const next = { ...current, speciesColors };
          persistTheme(next);
          return next;
        });
      },
      resetSpeciesColors: () => {
        setTheme((current) => {
          const next = { ...current, speciesColors: {} };
          persistTheme(next);
          return next;
        });
      },
    };
  }, [theme, systemPrefersDark]);

  // Posée sur <html> : les fenêtres et menus s'ouvrent hors de ce bloc. Sur un
  // écran tactile, « compacte » rapetisserait les cibles sous 44 px : elle n'y
  // change rien.
  const density = theme.displayOptions.density;
  useEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const applied = density === "compact" && coarse ? "normal" : density;
    const root = document.documentElement;
    if (applied === "normal") root.style.removeProperty("--spacing");
    else root.style.setProperty("--spacing", densitySpacing[applied]);
    return () => { root.style.removeProperty("--spacing"); };
  }, [density]);

  const { effectiveMode } = value;
  const dark = effectiveMode === "dark";
  const palettePreset = presetForMode(effectiveMode, theme.palette);
  const displayOptions: DashboardDisplayOptions = theme.displayOptions;
  // Les tons dérivés (fond pastel, bordure accentuée, survol) sont fixés par
  // la palette CSS pour sa couleur principale d'origine ; ils ne sont
  // recalculés que si la couleur principale a été personnalisée, pour rester
  // accordés à cette nouvelle couleur.
  const customPrimary = theme.primaryColor.toUpperCase() !== palettePreset.primaryColor.toUpperCase();
  const style = {
    "--theme-primary": theme.primaryColor,
    "--theme-secondary": theme.secondaryColor,
    "--theme-accent": theme.accentColor,
    ...(dark ? {} : { "--theme-action": theme.primaryColor }),
    ...(customPrimary
      ? {
          "--theme-primary-hover": "color-mix(in srgb, var(--theme-primary) 84%, black)",
          "--theme-brand": theme.primaryColor,
          "--theme-soft": "color-mix(in srgb, var(--theme-primary) 13%, var(--theme-surface))",
          "--theme-soft-strong": "color-mix(in srgb, var(--theme-primary) 22%, var(--theme-surface))",
          "--theme-border-strong": "color-mix(in srgb, var(--theme-primary) 40%, var(--theme-surface))",
          // Émeraude : item actif plein (texte blanc) — suit déjà
          // --theme-primary. 1002 Pattes : item actif pastel, à réaccorder.
          ...(theme.palette === "classic"
            ? { "--theme-sidebar-active-bg": theme.primaryColor }
            : { "--theme-sidebar-active-bg": "var(--theme-soft)", "--theme-sidebar-active-text": theme.primaryColor }),
        }
      : {}),
    "--theme-card-radius": displayOptions.roundedCards ? "8px" : "4px",
    "--theme-font-family": fontFamilyVars[displayOptions.fontFamily],
    ...placeColorVariables(places.placeColors),
  } as unknown as CSSProperties;

  return (
    <DashboardThemeContext.Provider value={value}>
      <PlaceColorsContext.Provider value={places}>
      <div
        className="dashboard-theme-surface min-h-screen"
        data-dashboard-theme
        data-theme={effectiveMode}
        data-palette={theme.palette}
        data-animations={displayOptions.smoothAnimations ? "on" : "off"}
        style={style}
      >
        {/* Curseur en patte : réglage propre à cet appareil, éteint par
            défaut, aux couleurs du thème choisi. */}
        {displayOptions.pawCursor || displayOptions.pawTrail ? (
          <PawCursor
            replaceCursor={displayOptions.pawCursor}
            trail={displayOptions.pawTrail}
            color={displayOptions.pawColor || theme.primaryColor}
            // Couleur choisie : le ton soutenu en est dérivé. Couleur du
            // thème : la seconde couleur du thème va déjà avec la première.
            strongColor={displayOptions.pawColor ? undefined : theme.secondaryColor}
          />
        ) : null}
        {children}
      </div>
      </PlaceColorsContext.Provider>
    </DashboardThemeContext.Provider>
  );
}

export function usePlaceColors() {
  return useContext(PlaceColorsContext);
}

export function useDashboardTheme() {
  const context = useContext(DashboardThemeContext);
  if (!context) throw new Error("useDashboardTheme doit être utilisé dans DashboardThemeProvider");
  return context;
}
