"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DashboardCard, DashboardEmptyState, dashboardFooterLinkClassName } from "@/components/dashboard/dashboard-card";
import { daysBetween, referenceDate } from "@/components/dashboard/dashboard-date";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-provider";
import { Icon } from "@/components/ui/icon";
import { SpeciesGlyph } from "@/components/ui/species-avatar";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { sendRemindersBulkAction } from "@/lib/reminders-actions";
import { notify } from "@/lib/notify";
import type { Reminder } from "@/data/reminders";

/** Retard en jours : rouge au-delà d'un mois, orange au-delà de dix jours. */
function delayTone(days: number): "late" | "soon" | "recent" {
  if (days > 30) return "late";
  if (days > 10) return "soon";
  return "recent";
}

const toneClassName: Record<ReturnType<typeof delayTone>, string> = {
  late: "bg-animeo-danger-soft text-animeo-danger",
  soon: "bg-animeo-warning-soft text-animeo-warning",
  recent: "bg-animeo-bg text-animeo-muted",
};

/**
 * Relances à envoyer (refonte de l'accueil, phase 5, maquette validée le
 * 2026-12-08) : l'espèce, l'animal et son propriétaire, le retard en
 * couleur, et « Envoyer » sur chaque ligne — le message habituel des envois
 * groupés. « Tout relancer » écrit à tous les clients concernés d'un coup,
 * après une confirmation qui dit combien.
 */
export function DashboardRemindersCard({ reminders }: { reminders: Reminder[] }) {
  const router = useRouter();
  const confirm = useConfirm();
  const mounted = useHasMounted();
  const [sending, setSending] = useState<Set<string>>(new Set());
  const dueReminders = useMemo(
    () => reminders.filter((reminder) => reminder.status === "À relancer").sort((first, second) => first.dueDate.localeCompare(second.dueDate)),
    [reminders],
  );
  const visible = dueReminders.slice(0, 4);
  const busy = sending.size > 0;

  async function send(ids: string[]) {
    setSending(new Set(ids));
    const result = await sendRemindersBulkAction(ids);
    setSending(new Set());
    if (result.sentIds.length > 0) {
      const many = result.sentIds.length > 1;
      notify.success(`${result.sentIds.length} relance${many ? "s envoyées" : " envoyée"}.`);
      router.refresh();
    }
    if (result.failedNames.length > 0) notify.error(`Échec de l'envoi pour : ${result.failedNames.join(", ")}.`);
  }

  async function sendAll() {
    const count = dueReminders.length;
    const confirmed = await confirm({
      title: `Relancer ${count} client${count > 1 ? "s" : ""} ?`,
      message: `Chacun reçoit par e-mail le message de relance habituel, avec le lien vers votre page de réservation.`,
      confirmLabel: `Envoyer ${count} relance${count > 1 ? "s" : ""}`,
    });
    if (confirmed) await send(dueReminders.map((reminder) => reminder.id));
  }

  return (
    <DashboardCard
      icon="send"
      tone="warning"
      title="Relances à envoyer"
      count={{ value: dueReminders.length, label: "relances en attente" }}
      action={dueReminders.length > 1 ? (
        <Button type="button" size="sm" className="max-sm:min-h-11" variant="secondary" disabled={busy} onClick={() => void sendAll()} icon={<Icon name="send" className="h-4 w-4 max-sm:hidden" />}>
          Tout relancer
        </Button>
      ) : undefined}
      footer={<Link href="/dashboard/rappels" className={dashboardFooterLinkClassName()}><Icon name="send" className="h-4 w-4" />Voir toutes les relances</Link>}
    >
      {visible.length > 0 ? (
        <ul className="divide-y divide-animeo-border-soft">
          {visible.map((reminder) => {
            const days = mounted ? Math.max(0, -daysBetween(reminder.dueDate, referenceDate())) : null;
            return (
              <li key={reminder.id} data-testid="dashboard-reminder" className="flex items-center gap-3 py-2.5 first:pt-0">
                <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-animeo-soft text-animeo-dark">
                  <SpeciesGlyph species={reminder.animalSpecies} className="h-5 w-5" />
                </span>
                {/* Sur téléphone, le retard passe sous le nom : sinon le nom n'a plus la place. */}
                <span className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <Link href="/dashboard/rappels?filtre=a-relancer" className="max-w-full min-w-0 truncate rounded text-sm hover:underline sm:flex-1">
                    <span className="font-medium text-animeo-dark">{reminder.animalName}</span>
                    <span className="text-animeo-muted"> · {reminder.clientName}</span>
                  </Link>
                  {days !== null ? (
                    <span data-testid="reminder-delay" data-tone={delayTone(days)} className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums ${toneClassName[delayTone(days)]}`}>
                      {days === 0 ? "aujourd’hui" : `${days} j de retard`}
                    </span>
                  ) : (
                    // Avant l'hydratation : la place du retard est déjà prise, la ligne ne bouge pas.
                    <span aria-hidden="true" className="invisible shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums">00 j de retard</span>
                  )}
                </span>
                <Button type="button" size="sm" className="max-sm:min-h-11" variant="secondary" disabled={busy} onClick={() => void send([reminder.id])} aria-label={`Envoyer la relance — ${reminder.animalName}, ${reminder.clientName}`} icon={<Icon name="send" className="h-4 w-4" />}>
                  {sending.has(reminder.id) ? "Envoi…" : "Envoyer"}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <DashboardEmptyState icon="bell" title="Aucune relance à envoyer" message="Vos clients sont tous à jour." />
      )}
    </DashboardCard>
  );
}
