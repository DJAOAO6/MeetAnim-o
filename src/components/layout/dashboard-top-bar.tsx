"use client";

import { NotificationsBell } from "@/components/dashboard/notifications-bell";
import { LiveClock } from "@/components/layout/live-clock";
import { HeaderSearch } from "@/components/search/header-search";
import { WeatherNow } from "@/components/layout/weather-now";

/**
 * Barre du haut, à partir de 768 px (refonte de l'accueil, 2026-12-08). Elle
 * commence à droite du menu latéral, qui garde le logo et toute la hauteur
 * (demande de Loïc : les deux zones bien séparées). Trois colonnes — 1fr /
 * 600 px au plus / 1fr — pour que la recherche soit au centre du contenu :
 * - à gauche, le repli du menu ;
 * - au centre, la recherche ;
 * - à droite, la date et l'heure, la météo et la cloche.
 * Les côtés ne descendent jamais sous la largeur de leur contenu : sur un
 * écran étroit, c'est la recherche qui cède la place.
 * Ni avatar (il est en bas du menu) ni « Nouveau rendez-vous » (le bouton
 * flottant le porte). Sous 768 px, le bandeau du téléphone garde sa place.
 */
export function DashboardTopBar() {
  return (
    <header
      data-testid="dashboard-top-bar"
      className="dashboard-top-bar fixed right-0 left-0 top-0 z-[45] hidden has-[[data-search-open]]:z-[56] transition-[left] duration-200 ease-out md:left-[var(--sidebar-width)] h-[var(--topbar-h)] grid-cols-[minmax(max-content,1fr)_minmax(0,600px)_minmax(max-content,1fr)] items-center gap-4 border-b border-animeo-border bg-animeo-surface px-4 md:grid lg:gap-6 lg:px-6"
    >
      {/* Colonne gauche vide (le bouton de repli est dans l'en-tête du menu,
          layout L1) : elle équilibre la grille jusqu'à la phase suivante. */}
      <div aria-hidden="true" />

      <div className="min-w-0">
        {/* Suggestions pendant la frappe, Ctrl+K pour y venir (chantier C5). */}
        <HeaderSearch variant="bar" />
      </div>

      <div className="flex min-w-0 items-center justify-end gap-3 lg:gap-4">
        <LiveClock />
        <span aria-hidden="true" className="hidden h-6 w-px bg-animeo-border xl:block" />
        <WeatherNow />
        <NotificationsBell />
      </div>
    </header>
  );
}
