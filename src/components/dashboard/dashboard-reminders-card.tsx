"use client";

import Link from "next/link";
import { useMemo } from "react";
import { DashboardCard, DashboardEmptyState, dashboardFooterLinkClassName } from "@/components/dashboard/dashboard-card";
import { relativeDayLabel } from "@/components/dashboard/dashboard-date";
import type { Reminder } from "@/data/reminders";
import { Mail } from "lucide-react";
import { Icon } from "@/components/ui/icon";

export function DashboardRemindersCard({ reminders }: { reminders: Reminder[] }) {
  const dueReminders = useMemo(
    () => reminders.filter((reminder) => reminder.status === "À relancer").sort((first, second) => first.dueDate.localeCompare(second.dueDate)),
    [reminders],
  );
  const visible = dueReminders.slice(0, 4);

  return (
    <DashboardCard
      icon="send"
      tone="warning"
      // « Relances » : le nom de la page depuis la phase 5.
      title="Relances à envoyer"
      count={{ value: dueReminders.length, label: "relances en attente" }}
      footer={<Link href="/dashboard/rappels" className={dashboardFooterLinkClassName()}><Icon name="send" className="h-4 w-4" />Voir toutes les relances</Link>}
    >
      {visible.length > 0 ? (
        <ul className="-mx-2 divide-y divide-animeo-border-soft">
          {visible.map((reminder) => (
            <li key={reminder.id}>
              <Link href="/dashboard/rappels?filtre=a-relancer" className="flex min-h-11 items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-animeo-bg">
                <span className="min-w-0 flex-1 truncate text-sm">
                  <span className="font-medium text-animeo-dark">{reminder.animalName}</span>
                  <span className="text-animeo-muted"> · {reminder.clientName}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-animeo-muted">{relativeDayLabel(reminder.dueDate)}</span>
                <Mail aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <DashboardEmptyState icon="bell" title="Aucune relance à envoyer" message="Vos clients sont tous à jour." />
      )}
    </DashboardCard>
  );
}

