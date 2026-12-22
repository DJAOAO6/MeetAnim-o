"use client";

import { useCurrentUser } from "@/components/auth/current-user-provider";
import { AvailabilityStatusCard } from "@/components/dashboard/availability-status-card";

/**
 * En-tête du tableau de bord : la ligne d'actions partagée, puis le bonjour.
 *
 * Refonte de décembre 2026 (piste E1) : le bandeau ne porte plus de slogan
 * ni de boutons. Il dit ce que l'on vient chercher le matin — quel jour on
 * est, et si les clients peuvent réserver — en une ligne, et rend la place au
 * planning du jour juste dessous. L'état d'ouverture y remplace les deux
 * cartes d'ouverture, qui restent disponibles comme blocs.
 *
 * « Nouveau rendez-vous » est dans les boutons flottants, sur tous les écrans.
 */
export function DashboardHeader() {
  const user = useCurrentUser();

  return (
    <header className="mb-[var(--dashboard-gap)]">
      {/* Version sobre (décembre 2026) : le bonjour sans cadre ni
          illustration. La date est dans la carte date et heure, en haut à
          droite. Au doigt, les deux sont dans la barre de la page
          (dashboard-handheld.tsx). */}
      <section className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-animeo-dark handheld:hidden">
          Bonjour {user?.firstName ?? ""}
        </h1>
        {/* Ouverture du jour, cabinet et domicile, en tuiles (7 décembre 2026). */}
        <div className="mt-3 handheld:mt-0">
          <AvailabilityStatusCard />
        </div>
      </section>
    </header>
  );
}
