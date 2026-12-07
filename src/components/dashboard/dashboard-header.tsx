"use client";

import { useAppointments } from "@/components/appointments/appointments-context";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { AvailabilityStatusCard } from "@/components/dashboard/availability-status-card";
import { DashboardPhoneGlance } from "@/components/dashboard/dashboard-phone-glance";
import { HeaderActions } from "@/components/layout/header-actions";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useHasMounted } from "@/components/ui/use-has-mounted";

const todayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/**
 * En-tête du tableau de bord : la ligne d'actions partagée, puis le bonjour.
 *
 * Refonte de décembre 2026 (piste E1) : le bandeau ne porte plus de slogan
 * ni de boutons. Il dit ce que l'on vient chercher le matin — quel jour on
 * est, et si les clients peuvent réserver — en une ligne, et rend la place au
 * planning du jour juste dessous. L'état d'ouverture y remplace les deux
 * cartes d'ouverture, qui restent disponibles comme blocs.
 *
 * « Nouveau rendez-vous » est dans les boutons flottants sur ordinateur ; sur
 * téléphone, où ils sont masqués, il reste ici.
 */
export function DashboardHeader() {
  const user = useCurrentUser();
  const { openNewAppointment } = useAppointments();
  // La date du jour dépend du fuseau du navigateur : elle n'est écrite
  // qu'après montage, pour que le rendu serveur et le navigateur concordent.
  const mounted = useHasMounted();

  return (
    <header className="mb-[var(--dashboard-gap)]">
      <div className="mb-[var(--dashboard-card-gap)] hidden justify-end md:flex">
        <HeaderActions />
      </div>

      {/* Version sobre (décembre 2026) : le bonjour sans cadre ni
          illustration. La date est dans la carte date et heure, en haut à
          droite ; sur téléphone, où cette carte n'est pas, elle reste ici. */}
      <section className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-animeo-dark">
          Bonjour {user?.firstName ?? ""}
        </h1>
        {/* La date sur sa propre ligne, sur téléphone seulement : sur
            ordinateur, la petite carte de l'en-tête la donne déjà. */}
        <p className="text-sm text-animeo-muted first-letter:uppercase md:hidden">{mounted ? todayFormat.format(new Date()) : "Aujourd’hui"}</p>
        {/* Téléphone (lot 3, A12) : le prochain rendez-vous et ce qui attend. */}
        <DashboardPhoneGlance />
        {/* Ouverture du jour, cabinet et domicile, en tuiles (7 décembre 2026). */}
        <div className="mt-3">
          <AvailabilityStatusCard />
        </div>
        <div className="mt-2 md:hidden">
          <Button type="button" onClick={() => openNewAppointment()} icon={<Icon name="calendarPlus" className="h-4.5 w-4.5" />} className="w-full sm:w-auto">
            Nouveau rendez-vous
          </Button>
        </div>
      </section>
    </header>
  );
}
