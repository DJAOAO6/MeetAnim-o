"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { ReminderModal } from "@/components/reminders/reminder-modal";
import { ReminderScheduleModal, type ReminderFormValue } from "@/components/reminders/reminder-schedule-modal";
import { RemindersTable } from "@/components/reminders/reminders-table";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { notify } from "@/lib/notify";
import { ignoreReminderAction, saveReminderAction, sendReminderAction, sendRemindersBulkAction } from "@/lib/reminders-actions";
import type { Reminder, ReminderClientOption, ReminderStatus } from "@/data/reminders";

type PeriodFilter = "current" | "next" | "all";
type StatusFilter = "all" | Exclude<ReminderStatus, "À venir">;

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

const statsConfig: Array<{
  key: keyof RemindersViewProps["initialStats"];
  label: string;
  icon: IconName;
}> = [
  { key: "due", label: "À relancer", icon: "bellRing" },
  { key: "sent", label: "Rappels envoyés", icon: "mailCheck" },
  { key: "booked", label: "RDV repris", icon: "calendarCheck" },
  { key: "upcoming", label: "À venir", icon: "calendarClock" },
];

const periodFilters: Array<{ value: PeriodFilter; label: string }> = [
  { value: "current", label: "Ce mois-ci" },
  { value: "next", label: "Mois prochain" },
  { value: "all", label: "Tous" },
];

const statusFilters: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "Tous" },
  { value: "À relancer", label: "À relancer" },
  { value: "Rappel envoyé", label: "Rappel envoyé" },
  { value: "RDV repris", label: "RDV repris" },
  { value: "Ignoré", label: "Ignoré" },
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
      />

      {/* Une bande de chiffres comme à l'accueil, plutôt que quatre cartes à
          icône dans un carré coloré. Seul « À relancer » prend une couleur :
          c'est le chiffre qui demande d'agir. */}
      <section aria-label="Statistiques des relances" className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-animeo-border bg-animeo-border xl:grid-cols-4">
        {statsConfig.map((item) => (
          <div key={item.key} className="bg-white px-4 py-3.5 sm:px-5">
            <p className="flex items-center gap-1.5 text-sm text-animeo-muted">
              <Icon name={item.icon} className="h-4 w-4 shrink-0" />
              {item.label}
            </p>
            <p className={`mt-1 text-2xl font-semibold tabular-nums ${item.key === "due" && stats.due > 0 ? "text-animeo-warning" : "text-animeo-dark"}`}>{stats[item.key]}</p>
          </div>
        ))}
      </section>

      <div className="mb-6 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between xl:gap-6">
        <label className="relative block w-full xl:max-w-sm">
          <span className="sr-only">Rechercher un client ou un animal</span>
          <Search aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-animeo-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un client ou un animal"
            className="h-11 w-full rounded-lg border border-animeo-border bg-white pl-10 pr-4 text-sm text-animeo-dark outline-none transition placeholder:text-animeo-subtle focus:border-animeo"
          />
        </label>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
          <FilterGroup label="Période" filters={periodFilters} value={periodFilter} onChange={setPeriodFilter} />
          <FilterGroup label="Statut" filters={statusFilters} value={statusFilter} onChange={setStatusFilter} />
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-animeo-dark">Liste des rappels</h2>
          <p className="mt-0.5 text-sm text-animeo-muted">{filteredReminders.length} rappel{filteredReminders.length > 1 ? "s" : ""} affiché{filteredReminders.length > 1 ? "s" : ""}</p>
        </div>
        {/* Les deux actions de la liste, côte à côte : une seule pleine,
            « Lancer les rappels ». Sur téléphone, elle passe en premier. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button type="button" variant="secondary" onClick={() => setScheduleReminder("new")} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>Programmer un rappel</Button>
          <Button type="button" onClick={launchDueReminders} icon={<Icon name="send" className="h-4 w-4" />} className="order-first sm:order-none">Lancer les rappels</Button>
        </div>
      </div>

      {selectedIds.size > 0 ? (
        <div className="sticky top-4 z-30 mb-4 flex flex-col gap-3 rounded-2xl bg-animeo-dark px-5 py-4 text-white shadow-[0_12px_32px_rgb(var(--theme-shadow-rgb)/0.22)] sm:flex-row sm:items-center sm:justify-between">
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

function FilterGroup<T extends string>({ label, filters, value, onChange }: {
  label: string;
  filters: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
      <span aria-hidden="true" className="shrink-0 text-xs text-animeo-muted sm:w-12">{label}</span>
      <div className="flex flex-wrap gap-1">
        {filters.map((filter) => (
          <button
            key={filter.value}
            type="button"
            onClick={() => onChange(filter.value)}
            aria-pressed={value === filter.value}
            className={`min-h-11 rounded-lg border px-3 text-xs font-medium transition sm:min-h-9 ${
              value === filter.value
                ? "border-animeo bg-animeo text-white"
                : "border-animeo-border bg-white text-animeo-dark hover:border-animeo"
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>
    </div>
  );
}

