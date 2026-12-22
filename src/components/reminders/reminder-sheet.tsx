"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarCog, ChevronRight, EyeOff, PawPrint, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { Reminder } from "@/data/reminders";
import { deNom } from "@/lib/format";

/**
 * Un rappel, au doigt (chantier téléphone et tablette, lot 4) : la ligne ouvre
 * cette feuille, avec ce que le tableau de l'ordinateur montre en colonnes et
 * les mêmes gestes que son « ⋯ ».
 */
export function ReminderSheet({ reminder, statusLabel, onClose, onRemind, onEdit, onIgnore }: {
  reminder: Reminder;
  statusLabel: string;
  onClose: () => void;
  onRemind: (reminder: Reminder) => void;
  onEdit: (reminder: Reminder) => void;
  onIgnore: (reminder: Reminder) => void;
}) {
  const open = reminder.status === "À relancer" || reminder.status === "À venir";
  const then = (action: (reminder: Reminder) => void) => () => { onClose(); action(reminder); };
  const dueDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${reminder.dueDate}T12:00:00`));
  return (
    <Modal
      title={`Rappel ${deNom(reminder.animalName)}`}
      meta={[reminder.clientName, reminder.animalSpecies.toLocaleLowerCase("fr-FR")].filter(Boolean).join(" · ")}
      onClose={onClose}
      size="sm"
      footer={reminder.status === "À relancer" ? <Button type="button" onClick={then(onRemind)} icon={<Send aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />}>Relancer</Button> : undefined}
    >
      <dl className="grid gap-2.5 text-[15px]">
        <Line label="Statut">{statusLabel}</Line>
        <Line label="Date du rappel">{dueDate}</Line>
        <Line label="Délai">{reminder.delay}</Line>
        <Line label="Dernière consultation">{reminder.lastConsultation}</Line>
      </dl>
      {reminder.note ? <p className="mt-3 whitespace-pre-line rounded-lg bg-animeo-bg px-3.5 py-3 text-sm text-animeo-dark [overflow-wrap:anywhere]">{reminder.note}</p> : null}
      <div className="mt-3 divide-y divide-animeo-border-soft border-t border-animeo-border-soft">
        {open ? <button type="button" onClick={then(onEdit)} className={rowClassName}><CalendarCog aria-hidden="true" className={iconClassName} strokeWidth={1.75} />Modifier la date</button> : null}
        {open || reminder.status === "Rappel envoyé" ? <button type="button" onClick={then(onIgnore)} className={rowClassName}><EyeOff aria-hidden="true" className={iconClassName} strokeWidth={1.75} />Ignorer</button> : null}
        <Link href={`/dashboard/clients/${reminder.clientId}?animal=${reminder.animalId}`} className={rowClassName}>
          <PawPrint aria-hidden="true" className={iconClassName} strokeWidth={1.75} />
          <span className="flex-1">Fiche animal</span>
          <ChevronRight aria-hidden="true" className="h-4 w-4 text-animeo-subtle" />
        </Link>
      </div>
    </Modal>
  );
}

const rowClassName = "flex min-h-[52px] w-full items-center gap-3.5 text-left text-[15px] font-medium text-animeo-dark active:bg-animeo-bg";
const iconClassName = "h-5 w-5 shrink-0 text-animeo-muted";

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-animeo-muted">{label}</dt>
      <dd className="text-right font-medium text-animeo-dark">{children}</dd>
    </div>
  );
}
