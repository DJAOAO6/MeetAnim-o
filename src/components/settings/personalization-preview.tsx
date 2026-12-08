"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { CalendarDays, Home, Users } from "lucide-react";
import { fontFamilyVars, type DashboardDisplayOptions, type DashboardThemeMode, type ThemePalette } from "@/data/dashboard-theme";

type PersonalizationPreviewProps = {
  firstName: string;
  mode: DashboardThemeMode;
  palette: ThemePalette;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  displayOptions: DashboardDisplayOptions;
};

function subscribeToScheme(onChange: () => void) {
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Aperçu de l'apparence (lot 5, A24) : un petit accueil — menu, bonjour, un
 * rendez-vous, le bouton principal et un badge — peint avec la palette et le
 * mode du brouillon, avant d'enregistrer. Mêmes variables CSS que le vrai
 * thème (data-palette, data-theme), pour que l'aperçu ne mente pas.
 */
export function PersonalizationPreview({ firstName, mode, palette, primaryColor, secondaryColor, accentColor, displayOptions }: PersonalizationPreviewProps) {
  const prefersDark = useSyncExternalStore(subscribeToScheme, () => window.matchMedia("(prefers-color-scheme: dark)").matches, () => false);
  const dark = mode === "dark" || (mode === "auto" && prefersDark);
  const iconsOnly = displayOptions.iconsOnly;
  const narrow = iconsOnly || displayOptions.compactMenu;
  const style = {
    "--theme-primary": primaryColor,
    "--theme-secondary": secondaryColor,
    "--theme-accent": accentColor,
    "--theme-soft": "color-mix(in srgb, var(--theme-primary) 13%, var(--theme-surface))",
    "--theme-card-radius": displayOptions.roundedCards ? "8px" : "4px",
    fontFamily: fontFamilyVars[displayOptions.fontFamily],
  } as unknown as CSSProperties;

  const items = [
    { label: "Accueil", icon: Home, active: true },
    { label: "Agenda", icon: CalendarDays, active: false },
    { label: "Clients", icon: Users, active: false },
  ];

  return (
    <div className="xl:sticky xl:top-24">
      <p className="mb-2 text-sm font-semibold text-animeo-dark">Aperçu</p>
      <div
        data-testid="appearance-preview"
        data-palette={palette}
        data-theme={dark ? "dark" : "light"}
        style={style}
        aria-hidden="true"
        className="flex h-64 overflow-hidden rounded-lg border border-animeo-border bg-animeo-bg text-animeo-text"
      >
        <div className={`shrink-0 border-r border-animeo-border bg-animeo-sidebar p-2 text-[11px] transition-[width] ${narrow ? "w-12" : "w-24"}`}>
          <p className="mb-3 truncate px-1 text-[11px] font-bold text-animeo">{narrow ? "1002" : "1002 pattes"}</p>
          {items.map((item) => (
            <div key={item.label} className={`mb-1 flex items-center gap-1.5 rounded-md px-1.5 py-1.5 ${item.active ? "bg-animeo-soft font-semibold text-animeo" : "text-animeo-text"}`}>
              <item.icon className="h-3.5 w-3.5 shrink-0" />
              {iconsOnly ? null : <span className="truncate">{item.label}</span>}
            </div>
          ))}
        </div>
        <div className="min-w-0 flex-1 p-3">
          <p className="mb-2 text-sm font-semibold text-animeo-dark">Bonjour {firstName}</p>
          <div className="mb-2 rounded-[var(--theme-card-radius)] border border-animeo-border bg-animeo-surface p-2.5 text-[11.5px]">
            <p className="font-medium text-animeo-dark">10:15 · Filou (chien)</p>
            <p className="text-animeo-muted">Ostéopathie canine</p>
          </div>
          <span className="inline-block rounded-md px-2.5 py-1.5 text-[11.5px] font-semibold text-white" style={{ backgroundColor: primaryColor }}>Nouveau rendez-vous</span>
          <span className="ml-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold text-animeo-dark" style={{ backgroundColor: accentColor }}>3</span>
        </div>
      </div>
      <p className="mt-2 text-xs text-animeo-muted">L’aperçu suit chaque réglage, avant d’enregistrer.</p>
    </div>
  );
}
