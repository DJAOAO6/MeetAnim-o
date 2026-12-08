"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { ReminderModal } from "@/components/reminders/reminder-modal";
import { ReminderScheduleModal, type ReminderFormValue } from "@/components/reminders/reminder-schedule-modal";
import { RemindersTable } from "@/components/reminders/reminders-table";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { notify } from "@/lib/notify";
import { ignoreReminderAction, saveReminderAction, sendReminderAction, sendRemindersBulkAction } from "@/lib/reminders-actions";
import type { Reminder, ReminderClientOption, ReminderStatus } from "@/data/reminders";

type PeriodFilter = "current" | "next" | "all";
type StatusFilter = "all" | ReminderStatus;

type RemindersViewProps = {
  /** Ouvrir sur les seules relances à faire, toutes dates. */
  dueOnly?: boolean;
  initialReminders: Reminder[];
  initialStats: {
    due: number;
    sent: number;
    booked: number;
    upcoming: number;
  };
  clientOptions: ReminderClientOption[];
  professionalSlug: string;
  messageTemplate: string;
};

function referenceDate() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
}

// A18 : les chiffres sont les filtres. Toucher un chiffre filtre la liste,
// le toucher à nouveau la rend entière.
const statsConfig: Array<{
  key: keyof RemindersViewProps["initialStats"];
  label: string;
  status: ReminderStatus;
}> = [
  { key: "due", label: "À relancer", status: "À relancer" },
  { key: "upcoming", label: "À venir", status: "À venir" },
  { key: "sent", label: "Envoyés", status: "Rappel envoyé" },
  { key: "booked", label: "RDV repris", status: "RDV repris" },
];

const periodFilters: Array<{ value: PeriodFilter; label: string }> = [
  { value: "current", label: "Ce mois-ci" },
  { value: "next", label: "Mois prochain" },
  { value: "all", label: "Toutes les dates" },
];

export function RemindersView({ dueOnly = false, initialReminders, initialStats, clientOptions, professionalSlug, messageTemplate }: RemindersViewProps) {
  const router = useRouter();
  // saveReminderAction/sendReminderAction/... recalculent le statut et
  // (à la création) l'antériorité réelle côté serveur — plutôt que de
  // dupliquer cette logique côté client dans un état local, on affiche
  // directement les props (fraîches après chaque router.refresh() suivant
  // une mutation réussie, qui ré-exécute RappelsPage).
  const reminders = initialReminders;
  const stats = initialStats;
  const [query, setQuery] = useState("");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>(dueOnly ? "all" : "current");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(dueOnly ? "À relancer" : "all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeReminder, setActiveReminder] = useState<Reminder | null>(null);
  const [scheduleReminder, setScheduleReminder] = useState<Reminder | "new" | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isBulkSending, setIsBulkSending] = useState(false);

  const filteredReminders = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("fr-FR");

    return reminders.filter((reminder) => {
      const dueDate = new Date(`${reminder.dueDate}T12:00:00`);
      const today = referenceDate();
      const matchesCurrentMonth = dueDate.getFullYear() === today.getFullYear()
        && dueDate.getMonth() === today.getMonth();
      const nextMonthDate = new Date(today.getFullYear(), today.getMonth() + 1, 1, 12);
      const matchesNextMonth = dueDate.getFullYear() === nextMonthDate.getFullYear()
        && dueDate.getMonth() === nextMonthDate.getMonth();
      // « Ce mois-ci » garde aussi les relances en retard d'un mois passé :
      // elles restent à faire.
      const overdue = reminder.status === "À relancer" && dueDate < today;
      const matchesPeriod = periodFilter === "all"
        || (periodFilter === "current" && (matchesCurrentMonth || overdue))
        || (periodFilter === "next" && matchesNextMonth);
      const matchesStatus = statusFilter === "all" || reminder.status === statusFilter;
      const matchesQuery = !normalizedQuery
        || `${reminder.clientName} ${reminder.animalName}`.toLocaleLowerCase("fr-FR").includes(normalizedQuery);

      return matchesPeriod && matchesStatus && matchesQuery;
    });
  }, [periodFilter, query, reminders, statusFilter]);

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    const visibleIds = filteredReminders.map((reminder) => reminder.id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

    setSelectedIds((current) => {
      const next = new Set(current);
      visibleIds.forEach((id) => {
        if (allVisibleSelected) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  }

  async function markAsSent(ids: string[]) {
    const dueIds = reminders.filter((reminder) => ids.includes(reminder.id) && reminder.status === "À relancer").map((reminder) => reminder.id);

    if (dueIds.length === 0) {
      notify.info("Aucun rappel arrivé à échéance parmi la sélection.");
      setSelectedIds(new Set());
      return;
    }

    setIsBulkSending(true);
    const result = await sendRemindersBulkAction(dueIds);
    setIsBulkSending(false);
    setSelectedIds(new Set());

    if (result.sentIds.length > 0) {
      notify.success(`${result.sentIds.length} rappel${result.sentIds.length > 1 ? "s ont" : " a"} été envoyé${result.sentIds.length > 1 ? "s" : ""}.`);
    }
    if (result.failedNames.length > 0) {
      notify.error(`Échec de l'envoi pour : ${result.failedNames.join(", ")}.`);
    }
    if (result.sentIds.length > 0) router.refresh();
  }

  async function sendSingleReminder(reminder: Reminder, message: string) {
    setIsSending(true);
    const result = await sendReminderAction(reminder.id, message);
    setIsSending(false);

    if (!result.ok) {
      notify.error(result.error);
      return;
    }

    notify.success(`Le rappel de ${reminder.animalName} a été envoyé à ${reminder.clientName}.`);
    setActiveReminder(null);
    router.refresh();
  }

  async function ignoreReminder(reminder: Reminder) {
    setSelectedIds((current) => {
      const next = new Set(current);
      next.delete(reminder.id);
      return next;
    });

    const result = await ignoreReminderAction(reminder.id);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }

    notify.success(`Le rappel de ${reminder.animalName} a été ignoré.`);
    router.refresh();
  }

  async function saveScheduledReminder(value: ReminderFormValue) {
    setIsSaving(true);
    const result = await saveReminderAction(value);
    setIsSaving(false);

    if (!result.ok) {
      notify.error(result.error);
      return;
    }

    const animal = clientOptions.find((option) => option.id === value.clientId)?.animals.find((option) => option.id === value.animalId);
    notify.success(value.id ? `Le rappel de ${animal?.name ?? "l'animal"} a été modifié.` : `Le rappel de ${animal?.name ?? "l'animal"} a été programmé.`);
    setScheduleReminder(null);
    router.refresh();
  }

  // Pas de toast ici : le filtre et la sélection changent visiblement à
  // l'écran (liste filtrée sur "À relancer", cases cochées), un message
  // supplémentaire ferait doublon.
  function launchDueReminders() {
    const dueIds = reminders.filter((reminder) => reminder.status === "À relancer").map((reminder) => reminder.id);
    setPeriodFilter("all");
    setStatusFilter("À relancer");
    setSelectedIds(new Set(dueIds));
  }

  return (
    <>
      <PageHeader
        title="Relances"
        description="Suivez les animaux à relancer et gardez le contact avec vos clients."
        action={(
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => setScheduleReminder("new")} icon={<Plus aria-hidden="true" className="h-4 w-4" />} className="max-sm:shrink-0">
              Programmer<span className="max-sm:hidden">&nbsp;un rappel</span>
            </Button>
            {stats.due > 0 ? (
              <Button type="button" onClick={launchDueReminders} icon={<Icon name="send" className="h-4 w-4" />} className="whitespace-nowrap max-sm:flex-1">Lancer les rappels</Button>
            ) : null}
          </div>
        )}
      />

      {/* Les chiffres filtrent la liste. Seul « À relancer » prend une
          couleur : c'est le chiffre qui demande d'agir. */}
      <section aria-label="Statistiques des relances" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 sm:pb-0">
        {statsConfig.map((item) => {
          const active = statusFilter === item.status;
          const hot = item.key === "due" && stats.due > 0;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setStatusFilter(active ? "all" : item.status);
                if (!active && item.key === "due") setPeriodFilter("all");
              }}
              className={`min-w-[6.5rem] shrink-0 rounded-lg border px-3 py-2 text-left transition sm:px-4 sm:py-3 ${
                active
                  ? `border-2 ${hot ? "border-animeo-warning bg-animeo-warning-soft" : "border-animeo bg-animeo-soft"}`
                  : "border-animeo-border bg-white hover:border-animeo"
              }`}
            >
              <span className={`block text-xl font-semibold tabular-nums sm:text-2xl ${hot ? "text-animeo-warning" : "text-animeo-dark"}`}>{stats[item.key]}</span>
              <span className="block text-xs text-animeo-muted sm:text-sm">{item.label}</span>
            </button>
          );
        })}
      </section>

      <div className="mb-4 flex gap-2">
        <label className="relative block min-w-0 flex-1 xl:max-w-sm">
          <span className="sr-only">Rechercher un client ou un animal</span>
          <Search aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-animeo-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Client ou animal"
            className="h-11 w-full rounded-lg border border-animeo-border bg-white pl-10 pr-4 text-sm text-animeo-dark outline-none transition placeholder:text-animeo-subtle focus:border-animeo"
          />
        </label>
        <label className="shrink-0">
          <span className="sr-only">Période</span>
          <select
            value={periodFilter}
            onChange={(event) => setPeriodFilter(event.target.value as PeriodFilter)}
            className="h-11 rounded-lg border border-animeo-border bg-white pl-3 pr-8 text-sm font-medium text-animeo-dark outline-none focus:border-animeo"
          >
            {periodFilters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
          </select>
        </label>
      </div>

      <p className="mb-2 text-sm text-animeo-muted" aria-live="polite">
        {filteredReminders.length} rappel{filteredReminders.length > 1 ? "s" : ""} affiché{filteredReminders.length > 1 ? "s" : ""}
        {statusFilter !== "all" ? (
          <>
            {" · "}
            <button type="button" onClick={() => setStatusFilter("all")} className="font-medium text-animeo-dark underline underline-offset-2">Tout afficher</button>
          </>
        ) : null}
      </p>

      {selectedIds.size > 0 ? (
        <div className="sticky top-20 z-30 md:top-[calc(var(--topbar-h)+1rem)] mb-4 flex flex-col gap-3 rounded-2xl bg-animeo-dark px-5 py-4 text-white shadow-[0_12px_32px_rgb(var(--theme-shadow-rgb)/0.22)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-9 min-w-9 items-center justify-center rounded-xl bg-white/10 px-2 font-black">{selectedIds.size}</span>
            <p className="font-extrabold">{selectedIds.size} rappel{selectedIds.size > 1 ? "s" : ""} sélectionné{selectedIds.size > 1 ? "s" : ""}</p>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => setSelectedIds(new Set())}>Annuler</Button>
            <Button type="button" onClick={() => markAsSent(Array.from(selectedIds))} disabled={isBulkSending}>
              {isBulkSending ? "Envoi…" : "Envoyer les rappels"}
            </Button>
          </div>
        </div>
      ) : null}

      <RemindersTable
        reminders={filteredReminders}
        selectedIds={selectedIds}
        onToggleSelected={toggleSelected}
        onToggleAll={toggleAllVisible}
        onRemind={setActiveReminder}
        onEdit={setScheduleReminder}
        onIgnore={ignoreReminder}
      />

      {activeReminder ? (
        <ReminderModal reminder={activeReminder} professionalSlug={professionalSlug} messageTemplate={messageTemplate} sending={isSending} onClose={() => setActiveReminder(null)} onSend={sendSingleReminder} />
      ) : null}

      {scheduleReminder ? (
        <ReminderScheduleModal
          reminder={scheduleReminder === "new" ? undefined : scheduleReminder}
          clients={clientOptions}
          saving={isSaving}
          onClose={() => setScheduleReminder(null)}
          onSave={saveScheduledReminder}
        />
      ) : null}
    </>
  );
}
