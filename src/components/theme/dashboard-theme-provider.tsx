"use client";

import { PawCursor } from "@/components/ui/paw-cursor";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  defaultDashboardTheme,
  defaultDisplayOptions,
  customColorVariables,
  defaultPalette,
  densitySpacing,
  fontChoices,
  fontFamilyVars,
  isThemePalette,
  migrateRetiredTheme,
  presetForMode,
  resolvedColors,
  type DashboardDisplayOptions,
  type DashboardThemeMode,
  type DashboardThemeSettings,
  type NavigationAssetKey,
  type ThemePalette,
} from "@/data/dashboard-theme";
import type { AnimalSpecies } from "@/data/species";
import { savePlaceColorsAction, saveServiceColorsAction } from "@/lib/agenda-preferences-actions";
import { notify } from "@/lib/notify";
import { ORIGINAL_PLACE_COLORS, placeColorVariables, type PlaceColors, type ServiceColors } from "@/lib/place-colors";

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

/** Couleurs par prestation (demande de Loïc, 2026-12-24) : enregistrées avec le compte, comme celles des lieux. */
type ServiceColorsContextValue = { serviceColors: ServiceColors; changeServiceColors: (next: ServiceColors) => void };
const ServiceColorsContext = createContext<ServiceColorsContextValue>({ serviceColors: {}, changeServiceColors: () => {} });

/** Une couleur s'applique aussitôt, puis s'enregistre ; un échec rend la précédente. */
function useSavedColors<T>(initial: T, save: (next: T) => Promise<{ ok: boolean }>): [T, (next: T) => void] {
  const [colors, setColors] = useState(initial);
  const saved = useRef(initial);
  const timer = useRef<number | undefined>(undefined);
  const change = useCallback((next: T) => {
    setColors(next);
    // Le choix libre glisse d'une teinte à l'autre : seule la dernière part au serveur.
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const result = await save(next).catch(() => ({ ok: false }));
      if (result.ok) {
        saved.current = next;
        return;
      }
      setColors(saved.current);
      notify.error("La couleur n’a pas pu être enregistrée. Réessayez dans un instant.");
    }, 300);
  }, [save]);
  return [colors, change];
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
  const retired = migrateRetiredTheme(value);
  if (retired) return normalizeTheme({ ...value, ...retired });
  const palette: ThemePalette = isThemePalette(value.palette) ? value.palette : defaultPalette;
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

const NO_SERVICE_COLORS: ServiceColors = {};

export function DashboardThemeProvider({ children, placeColors: initialPlaceColors = ORIGINAL_PLACE_COLORS, serviceColors: initialServiceColors = NO_SERVICE_COLORS }: { children: ReactNode; placeColors?: PlaceColors; serviceColors?: ServiceColors }) {
  const [placeColors, changePlaceColors] = useSavedColors(initialPlaceColors, savePlaceColorsAction);
  const places = useMemo(() => ({ placeColors, changePlaceColors }), [placeColors, changePlaceColors]);
  const [serviceColors, changeServiceColors] = useSavedColors(initialServiceColors, saveServiceColorsAction);
  const ofServices = useMemo(() => ({ serviceColors, changeServiceColors }), [serviceColors, changeServiceColors]);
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
  const colors = resolvedColors(theme, dark);
  const displayOptions: DashboardDisplayOptions = theme.displayOptions;
  // Le thème vit en CSS (data-palette, data-theme) : on ne pose ici que ce
  // qui a été changé à la main. Poser aussi les couleurs du thème figeait sa
  // version claire en mode sombre.
  const style = {
    ...customColorVariables(theme, dark),
    "--theme-card-radius": displayOptions.roundedCards ? "8px" : "4px",
    "--theme-font-family": fontFamilyVars[displayOptions.fontFamily],
    ...placeColorVariables(places.placeColors),
  } as unknown as CSSProperties;

  // La barre du téléphone (heure, batterie) prend le fond de la page : dans
  // l'application installée, elle touche la barre de la page.
  const surfaceRef = useRef<HTMLDivElement>(null);
  const customBackground = (style as Record<string, unknown>)["--theme-background"];
  useEffect(() => {
    if (!surfaceRef.current) return;
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = getComputedStyle(surfaceRef.current).getPropertyValue("--theme-background").trim();
    document.head.append(meta);
    return () => meta.remove();
  }, [effectiveMode, theme.palette, customBackground]);

  return (
    <DashboardThemeContext.Provider value={value}>
      <PlaceColorsContext.Provider value={places}>
      <div
        ref={surfaceRef}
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
            color={displayOptions.pawColor || colors.primaryColor}
            // Couleur choisie : le ton soutenu en est dérivé. Couleur du
            // thème : la seconde couleur du thème va déjà avec la première.
            strongColor={displayOptions.pawColor ? undefined : colors.secondaryColor}
          />
        ) : null}
        <ServiceColorsContext.Provider value={ofServices}>{children}</ServiceColorsContext.Provider>
      </div>
      </PlaceColorsContext.Provider>
    </DashboardThemeContext.Provider>
  );
}

export function usePlaceColors() {
  return useContext(PlaceColorsContext);
}

export function useServiceColors() {
  return useContext(ServiceColorsContext);
}

export function useDashboardTheme() {
  const context = useContext(DashboardThemeContext);
  if (!context) throw new Error("useDashboardTheme doit être utilisé dans DashboardThemeProvider");
  return context;
}
