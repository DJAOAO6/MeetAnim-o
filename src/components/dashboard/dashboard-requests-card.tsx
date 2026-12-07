"use client";

import { useMemo } from "react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { DashboardCard, DashboardEmptyState } from "@/components/dashboard/dashboard-card";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });

/**
 * Demandes de rendez-vous en attente de réponse, à côté du planning du jour.
 *
 * Ce sont les seules choses de l'accueil qui attendent une décision du
 * praticien : elles n'étaient qu'un chiffre parmi cinq compteurs, sans nom ni
 * date. Ici chacune se lit d'une ligne et s'ouvre dans la gestion des
 * rendez-vous, là où l'on accepte, propose un autre créneau ou refuse.
 */
export function DashboardRequestsCard() {
  const { appointments, openManager } = useAppointments();
  const pending = useMemo(
    () => appointments
      .filter((appointment) => appointment.status === "pending")
      .sort((first, second) => `${first.date}T${first.start}`.localeCompare(`${second.date}T${second.start}`)),
    [appointments],
  );
  const visible = pending.slice(0, 4);

  return (
    <DashboardCard
      icon="calendarClock"
      tone={pending.length > 0 ? "warning" : "neutral"}
      title="Demandes en attente"
      count={pending.length > 0 ? { value: pending.length, label: "demandes" } : undefined}
      footer={pending.length > visible.length ? (
        <Button type="button" variant="secondary" className="w-full" onClick={() => openManager(undefined, { pendingOnly: true })} icon={<Icon name="calendarClock" className="h-4 w-4" />}>
          Voir les {pending.length} demandes
        </Button>
      ) : null}
    >
      {visible.length > 0 ? (
        <ul className="divide-y divide-animeo-border-soft">
          {visible.map((appointment) => (
            <li key={appointment.id} className="flex items-center gap-3 py-2.5 first:pt-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-animeo-dark">
                  {appointment.animalName || appointment.clientName}
                </span>
                <span className="block truncate text-xs text-animeo-muted">
                  {dayFormat.format(new Date(`${appointment.date}T12:00:00`))}, {appointment.start.replace(":", " h ")} · {appointment.mode === "cabinet" ? "cabinet" : "à domicile"}
                </span>
              </span>
              <Button type="button" variant="secondary" onClick={() => openManager(appointment.id)} aria-label={`Répondre à la demande — ${appointment.animalName || appointment.clientName}`} icon={<Icon name="reply" className="h-4 w-4" />}>
                Répondre
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <DashboardEmptyState title="Aucune demande en attente" message="Les demandes reçues par votre page de réservation apparaîtront ici." />
      )}
    </DashboardCard>
  );
}
