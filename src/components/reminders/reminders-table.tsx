"use client";

import { ActionMenuButton } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { SpeciesAvatar, SpeciesGlyph } from "@/components/ui/species-avatar";
import type { Reminder, ReminderStatus } from "@/data/reminders";
import { CalendarCog, EyeOff, PawPrint, Send } from "lucide-react";
import { deNom } from "@/lib/format";

type RemindersTableProps = {
  reminders: Reminder[];
  /** Les cases n'existent qu'en mode sélection : pas de colonne vide sinon. */
  selectionMode: boolean;
  selectedIds: Set<string>;
  onToggleSelected: (id: string) => void;
  onToggleAll: () => void;
  onRemind: (reminder: Reminder) => void;
  onEdit: (reminder: Reminder) => void;
  onIgnore: (reminder: Reminder) => void;
  /** Au doigt, la ligne entière ouvre le rappel. */
  onOpen: (reminder: Reminder) => void;
};

// Une couleur par statut, prise dans les jetons du thème (clair et sombre) :
// ambre à relancer, bleu à venir, violet discret envoyé, vert RDV repris,
// gris ignoré. Le libellé est toujours écrit : la couleur n'est jamais seule.
const statusStyles: Record<ReminderStatus, string> = {
  "À relancer": "bg-animeo-warning-soft text-animeo-warning",
  "À venir": "bg-animeo-info-soft text-animeo-home-text",
  "Rappel envoyé": "bg-animeo-tour-soft text-animeo-tour-text",
  "RDV repris": "bg-animeo-positive-soft text-animeo-positive",
  "Ignoré": "bg-animeo-border-soft text-animeo-muted",
};

export const reminderStatusLabel: Record<ReminderStatus, string> = {
  "À relancer": "À relancer",
  "À venir": "À venir",
  "Rappel envoyé": "Envoyé",
  "RDV repris": "RDV repris",
  "Ignoré": "Ignoré",
};

const desktopColumns = "grid-cols-[minmax(0,1.2fr)_minmax(0,.9fr)_minmax(0,.9fr)_minmax(0,.55fr)_minmax(0,.9fr)_minmax(0,.7fr)_168px]";
const desktopColumnsWithSelection = "grid-cols-[28px_minmax(0,1.2fr)_minmax(0,.9fr)_minmax(0,.9fr)_minmax(0,.55fr)_minmax(0,.9fr)_minmax(0,.7fr)_168px]";

function formatDate(date: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" })
    .format(new Date(`${date}T12:00:00`));
}

export function RemindersTable(props: RemindersTableProps) {
  const { reminders, selectionMode, selectedIds, onToggleAll } = props;
  const allSelected = reminders.length > 0 && reminders.every((reminder) => selectedIds.has(reminder.id));
  const columns = selectionMode ? desktopColumnsWithSelection : desktopColumns;

  if (reminders.length === 0) {
    return (
      <div className="px-6 py-14 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-animeo-soft text-animeo-dark">
          <Icon name="bell" className="h-6 w-6" />
        </div>
        <h3 className="mt-3 font-semibold text-animeo-dark">Aucun rappel ici</h3>
        <p className="mt-1 text-sm text-animeo-muted">Changez d’onglet, de recherche ou de période.</p>
      </div>
    );
  }

  return (
    <>
      {/* Tableau à partir de xl : à 1024 px la place utile est trop étroite
          pour sept colonnes, la liste à une colonne y est plus lisible. */}
      <div className="hidden xl:block handheld:hidden!" role="table" aria-label="Rappels">
        <div role="row" className={`grid ${columns} items-center gap-4 border-b border-animeo-border-soft px-4 py-2.5 text-xs font-medium text-animeo-muted`}>
          {selectionMode ? (
            <span role="columnheader">
              <input type="checkbox" checked={allSelected} onChange={onToggleAll} aria-label="Sélectionner tous les rappels affichés" className="h-4 w-4 accent-animeo-brand" />
            </span>
          ) : null}
          <span role="columnheader">Client</span>
          <span role="columnheader">Animal</span>
          <span role="columnheader">Dernière consultation</span>
          <span role="columnheader">Délai</span>
          <span role="columnheader">Date du rappel</span>
          <span role="columnheader">Statut</span>
          <span role="columnheader" className="text-right"><span className="sr-only">Actions</span></span>
        </div>
        <div className="divide-y divide-animeo-border-soft">
          {reminders.map((reminder) => <DesktopRow key={reminder.id} reminder={reminder} columns={columns} {...props} />)}
        </div>
      </div>

      <div className="divide-y divide-animeo-border-soft xl:hidden handheld:block!">
        {reminders.map((reminder) => <MobileReminderRow key={reminder.id} reminder={reminder} {...props} />)}
      </div>
    </>
  );
}

function DesktopRow({ reminder, columns, selectionMode, selectedIds, onToggleSelected, onRemind, onEdit, onIgnore }: RemindersTableProps & { reminder: Reminder; columns: string }) {
  const selected = selectedIds.has(reminder.id);
  return (
    <div role="row" className={`grid ${columns} min-h-16 items-center gap-4 px-4 py-2.5 transition-colors ${selected ? "bg-animeo-soft/60" : "hover:bg-animeo-surface-alt"}`}>
      {selectionMode ? (
        <span role="cell">
          <input type="checkbox" checked={selected} onChange={() => onToggleSelected(reminder.id)} aria-label={`Sélectionner le rappel ${deNom(reminder.animalName)}`} className="h-4 w-4 accent-animeo-brand" />
        </span>
      ) : null}
      <ClientCell reminder={reminder} />
      <AnimalCell reminder={reminder} />
      <span role="cell" className="text-sm text-animeo-muted">{reminder.lastConsultation}</span>
      <span role="cell" className="text-sm text-animeo-dark">{reminder.delay}</span>
      <span role="cell" className="text-sm font-medium text-animeo-dark">{formatDate(reminder.dueDate)}</span>
      <span role="cell"><StatusBadge status={reminder.status} /></span>
      <span role="cell"><RowActions reminder={reminder} onRemind={onRemind} onEdit={onEdit} onIgnore={onIgnore} /></span>
    </div>
  );
}

/** A18 : une ligne par relance — qui, quand, et le geste à faire. */
function MobileReminderRow({ reminder, selectionMode, selectedIds, onToggleSelected, onRemind, onEdit, onIgnore, onOpen }: RemindersTableProps & { reminder: Reminder }) {
  const due = dueLine(reminder);
  return (
    <article className={`relative flex items-start gap-3 px-4 py-3 handheld:min-h-[68px] handheld:items-center handheld:py-2 handheld:active:bg-animeo-bg ${selectedIds.has(reminder.id) ? "bg-animeo-soft/60" : ""}`}>
      {/* Au doigt : toute la ligne ouvre le rappel, ou le coche en sélection. */}
      <button
        type="button"
        onClick={() => (selectionMode ? onToggleSelected(reminder.id) : onOpen(reminder))}
        aria-label={selectionMode ? `${selectedIds.has(reminder.id) ? "Retirer" : "Ajouter"} le rappel ${deNom(reminder.animalName)}` : `Voir le rappel ${deNom(reminder.animalName)}, ${reminder.clientName}, ${due.text.toLocaleLowerCase("fr-FR")}`}
        className="absolute inset-0 hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-animeo-dark handheld:block"
      />
      {selectionMode ? (
        <input type="checkbox" checked={selectedIds.has(reminder.id)} onChange={() => onToggleSelected(reminder.id)} aria-label={`Sélectionner le rappel ${deNom(reminder.animalName)}`} className="mt-1 h-5 w-5 shrink-0 accent-animeo-brand handheld:pointer-events-none handheld:relative handheld:mt-0" />
      ) : null}
      <span className="hidden shrink-0 handheld:flex"><SpeciesAvatar species={reminder.animalSpecies} size={44} /></span>
      <div className="min-w-0 flex-1 handheld:flex handheld:items-center handheld:gap-3">
        <p className="flex min-w-0 items-center gap-1.5 text-sm handheld:hidden">
          <SpeciesGlyph species={reminder.animalSpecies} className="h-4 w-4 shrink-0 text-animeo-muted" />
          <span className="truncate">
            <span className="font-semibold text-animeo-dark">{reminder.animalName}{reminder.animalSpecies ? ` (${reminder.animalSpecies.toLocaleLowerCase("fr-FR")})` : ""}</span>
            <span className="text-animeo-muted"> · {reminder.clientName}</span>
          </span>
        </p>
        <div className="hidden min-w-0 flex-1 handheld:block">
          <p className="truncate text-[15px] text-animeo-muted"><span className="font-semibold text-animeo-dark">{reminder.animalName}</span> · {reminder.clientName}</p>
          <p className={`truncate text-sm ${due.hot ? "font-medium text-animeo-warning" : "text-animeo-muted"}`}>{due.text}</p>
        </div>
        {/* Le geste du jour reste sur la ligne ; le reste est dans la feuille. */}
        {reminder.status === "À relancer" && !selectionMode ? (
          <button type="button" onClick={() => onRemind(reminder)} aria-label="Relancer" className="relative hidden h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--theme-sidebar-active-bg)] text-sm font-semibold text-[var(--theme-sidebar-active-text)] handheld:flex sm:px-4">
            <Send aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.75} />
            <span className="max-sm:hidden">Relancer</span>
          </button>
        ) : null}
        <div className="mt-1 flex items-center justify-between gap-3 handheld:hidden">
          <p className={`min-w-0 truncate text-xs ${due.hot ? "font-medium text-animeo-warning" : "text-animeo-muted"}`}>{due.text}</p>
          <RowActions reminder={reminder} onRemind={onRemind} onEdit={onEdit} onIgnore={onIgnore} />
        </div>
      </div>
    </article>
  );
}

function dueLine(reminder: Reminder): { text: string; hot: boolean } {
  const due = new Date(`${reminder.dueDate}T12:00:00`);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const days = Math.round((today.getTime() - due.getTime()) / 86_400_000);
  if (reminder.status === "À relancer") {
    if (days > 0) return { text: `En retard de ${days} jour${days > 1 ? "s" : ""}`, hot: true };
    return { text: "À relancer aujourd’hui", hot: true };
  }
  const short = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(due);
  const label: Record<ReminderStatus, string> = {
    "À relancer": "à relancer",
    "À venir": "à venir",
    "Rappel envoyé": "rappel envoyé",
    "RDV repris": "RDV repris",
    "Ignoré": "ignoré",
  };
  return { text: `${short} · ${label[reminder.status]}`, hot: false };
}

function ClientCell({ reminder }: { reminder: Reminder }) {
  const initials = reminder.clientName.split(" ").map((part) => part[0]).join("").slice(0, 2);

  return (
    <div role="cell" className="flex min-w-0 items-center gap-2.5">
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-animeo-soft text-xs font-semibold uppercase text-animeo-dark">{initials}</span>
      <span className="truncate text-sm font-semibold text-animeo-dark">{reminder.clientName}</span>
    </div>
  );
}

function AnimalCell({ reminder }: { reminder: Reminder }) {
  return (
    <div role="cell" className="flex min-w-0 items-center gap-2">
      <SpeciesGlyph species={reminder.animalSpecies} className="h-4 w-4 shrink-0 text-animeo-muted" />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-animeo-dark">{reminder.animalName}</p>
        <p className="truncate text-xs text-animeo-muted">{reminder.animalSpecies}</p>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: ReminderStatus }) {
  return <span className={`inline-flex w-fit items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[status]}`}>{reminderStatusLabel[status]}</span>;
}

function RowActions({ reminder, onRemind, onEdit, onIgnore }: Pick<RemindersTableProps, "onRemind" | "onEdit" | "onIgnore"> & { reminder: Reminder }) {
  const open = reminder.status === "À relancer" || reminder.status === "À venir";
  return (
    <div className="flex items-center justify-end gap-2">
      {reminder.status === "À relancer" ? (
        <Button type="button" variant="secondary" onClick={() => onRemind(reminder)} icon={<Send aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />}>Relancer</Button>
      ) : null}
      <ActionMenuButton
        label={`Plus d’actions pour ${reminder.animalName}`}
        sheetTitle={`Rappel ${deNom(reminder.animalName)}`}
        // Seulement les gestes qui ont un sens pour ce statut : un rendez-vous
        // repris ou un rappel ignoré ne se reprogramme ni ne s'ignore.
        items={[
          ...(open ? [{ label: "Modifier la date", icon: <CalendarCog aria-hidden="true" strokeWidth={1.75} />, onSelect: () => onEdit(reminder) }] : []),
          ...(open || reminder.status === "Rappel envoyé" ? [{ label: "Ignorer", icon: <EyeOff aria-hidden="true" strokeWidth={1.75} />, onSelect: () => onIgnore(reminder) }] : []),
          { label: "Fiche animal", icon: <PawPrint aria-hidden="true" strokeWidth={1.75} />, href: `/dashboard/clients/${reminder.clientId}` },
        ]}
      />
    </div>
  );
}
