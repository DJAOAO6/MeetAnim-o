"use client";

import { NotificationsBell } from "@/components/dashboard/notifications-bell";
import { LiveClock } from "@/components/layout/live-clock";
import { HeaderSearch } from "@/components/search/header-search";
import { WeatherNow } from "@/components/layout/weather-now";

/**
 * Barre du haut, à partir de 768 px (refonte de l'accueil, 2026-12-08 ;
 * carte flottante depuis le layout L1, décembre 2026). Elle commence une
 * marge à droite de la carte du menu latéral, qui garde le logo et le bouton
 * de repli, et se tient à une marge du haut et du bord droit de la fenêtre.
 * Trois colonnes — 1fr / 600 px au plus / 1fr — pour que la recherche soit au
 * centre du contenu :
 * - à gauche, rien : la colonne équilibre la droite ;
 * - au centre, la recherche ;
 * - à droite, la date et l'heure, la météo et la cloche.
 * La colonne de droite ne descend jamais sous la largeur de son contenu : sur
 * un écran étroit, c'est la recherche qui cède la place.
 * Ni avatar (il est en bas du menu) ni « Nouveau rendez-vous » (le bouton
 * flottant le porte). Sous 768 px, le bandeau du téléphone garde sa place.
 *
 * Derrière la barre, une bande du fond de l'application, du haut de la
 * fenêtre jusqu'au bas de la barre : le contenu qui défile ne se voit ni
 * au-dessus de la barre ni dans ses coins arrondis. Elle passe sous la barre
 * (z-45) et sous le menu (z-60), au-dessus du contenu.
 */
export function DashboardTopBar() {
  return (
    <>
      <div aria-hidden="true" data-testid="dashboard-top-band" className="fixed inset-x-0 top-0 z-[44] hidden h-[var(--topbar-bottom)] bg-animeo-bg md:block" />
      <header
        data-testid="dashboard-top-bar"
        className="dashboard-top-bar fixed top-[var(--layout-gap)] right-[calc(var(--layout-gap)+var(--scroll-lock-gap,0px))] left-[calc(var(--sidebar-width,260px)+2*var(--layout-gap))] z-[45] hidden has-[[data-search-open]]:z-[56] transition-[left] duration-200 ease-out h-[var(--topbar-h)] grid-cols-[minmax(0,1fr)_minmax(0,600px)_minmax(max-content,1fr)] items-center gap-4 rounded-floating border border-floating-border bg-animeo-surface px-4 shadow-floating md:grid lg:gap-6 lg:px-5"
      >
        <div className="col-start-2 min-w-0">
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
    </>
  );
}
