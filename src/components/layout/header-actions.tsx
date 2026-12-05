"use client";

import { HeaderSearch } from "@/components/search/header-search";
import { NotificationsBell } from "@/components/dashboard/notifications-bell";
import { LiveClock } from "@/components/layout/live-clock";

/**
 * Recherche et cloche : le bloc d'actions partagé, embarqué dans l'en-tête de
 * chaque page (PageHeader, DashboardHeader) plutôt que rendu séparément
 * au-dessus depuis le layout — pour que titre de page et actions tiennent sur
 * une seule rangée. Masqué sur mobile : la cloche et une loupe (recherche en
 * plein écran) sont dans le bandeau fixe de la sidebar.
 *
 * « Nouveau rendez-vous » et la gestion des rendez-vous restent dans les
 * boutons flottants (DashboardFloatingActions) : Loïc tient à ces raccourcis,
 * toujours au même endroit quelle que soit la page (décembre 2026).
 * La carte date et heure est revenue avec la version sobre, à gauche de la
 * recherche (demande de Loïc, décembre 2026).
 *
 * Le profil (avatar, nom, rôle, déconnexion) vit uniquement dans la sidebar.
 */
export function HeaderActions() {
  return (
    <div className="hidden shrink-0 items-center gap-3 md:flex">
      <LiveClock />
      {/* Suggestions pendant la frappe, Ctrl+K pour y venir (chantier C5). */}
      <HeaderSearch />

      <NotificationsBell />
    </div>
  );
}
