"use client";

import { useMemo } from "react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { Card } from "@/components/ui/card";
import { Icon, type IconName } from "@/components/ui/icon";
import { formatEuros } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import { dateId, referenceDate, startOfWeek, weekDatesFrom } from "@/components/dashboard/dashboard-date";
import type { Client } from "@/data/clients";

type Kpi = { label: string; value: string; detail: string; icon: IconName };

export function DashboardStats({ clients }: { clients: Client[] }) {
  const { appointments } = useAppointments();
  const currentUser = useCurrentUser();
  const canViewFinances = hasPermission(currentUser, "VIEW_FINANCES");

  const stats = useMemo(() => {
    const today = referenceDate();
    const todayId = dateId(today);
    const weekIds = new Set(weekDatesFrom(startOfWeek(today)).map(dateId));
    const active = appointments.filter((appointment) => appointment.status !== "cancelled");

    const monthPrefix = todayId.slice(0, 7);

    const todayCount = active.filter((appointment) => appointment.date === todayId).length;
    const weekCount = active.filter((appointment) => weekIds.has(appointment.date)).length;
        const monthCount = active.filter((appointment) => appointment.date.startsWith(monthPrefix)).length;
    const revenue = active
      .filter((appointment) => appointment.date.startsWith(monthPrefix) && (appointment.status === "confirmed" || appointment.status === "completed"))
      .reduce((sum, appointment) => sum + appointment.price, 0);

    const newClients = clients.filter((client) => {
      const created = new Date(client.createdAt);
      return created.getFullYear() === today.getFullYear() && created.getMonth() === today.getMonth();
    }).length;

    return { todayCount, weekCount, monthCount, revenue, newClients };
  }, [appointments, clients]);

  const cards: Kpi[] = [
    { label: "Aujourd’hui", value: String(stats.todayCount), detail: "rendez-vous", icon: "calendarCheck" },
    { label: "Cette semaine", value: String(stats.weekCount), detail: "rendez-vous, du lundi au dimanche", icon: "agenda" },
    { label: "Ce mois-ci", value: String(stats.monthCount), detail: "rendez-vous depuis le 1er", icon: "calendar" },
    { label: "Nouveaux clients", value: String(stats.newClients), detail: "ce mois-ci", icon: "userPlus" },
    // Les demandes en attente n'y sont plus : la carte « Demandes en
    // attente », à côté du planning, les nomme une à une. Une donnée montrée
    // deux fois fait douter de toutes les autres — c'est aussi pourquoi le
    // nombre de rappels n'est pas ici.
    ...(canViewFinances ? [{ label: "Chiffre d’affaires", value: formatEuros(stats.revenue), detail: "ce mois-ci, rendez-vous confirmés", icon: "euro" as IconName }] : []),
  ];

  return (
    // Une seule bande plutôt que cinq cartes à pastille : ces chiffres se
    // lisent ensemble, d'un balayage. Les filets entre cellules viennent du
    // fond de la grille (gap-px), ce qui les garde justes quand la bande
    // passe sur deux ou trois rangées.
    <Card className="h-full overflow-hidden p-0">
      <dl className={`grid grid-cols-2 gap-px bg-animeo-border-soft sm:grid-cols-3 ${cards.length === 5 ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
        {cards.map((card) => <KpiCell key={card.label} {...card} />)}
      </dl>
    </Card>
  );
}

/**
 * Cellule de chiffre clé, à structure **fixe** : libellé sur une ligne,
 * chiffre, puis détail. Les chiffres tombent donc tous à la même hauteur,
 * quelle que soit la longueur du libellé ou du montant.
 */
function KpiCell({ label, value, detail, icon }: Kpi) {
  return (
    <div data-testid="kpi-card" className="flex flex-col bg-animeo-surface px-[var(--dashboard-card-padding)] py-3 sm:py-4">
      <dt className="flex items-center gap-1.5 text-xs font-bold text-animeo-muted sm:text-sm">
        <Icon name={icon} className="h-4 w-4 shrink-0" />
        <span className="truncate">{label}</span>
      </dt>
      <dd data-testid="kpi-value" className="mt-1 text-xl font-black leading-none tabular-nums text-animeo-dark sm:mt-1.5 sm:text-[28px]">{value}</dd>
      <dd className="mt-1 text-xs text-animeo-muted max-sm:truncate sm:mt-1.5">{detail}</dd>
    </div>
  );
}
