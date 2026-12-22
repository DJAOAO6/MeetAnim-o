"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BellPlus, ListChecks, Plus } from "lucide-react";
import { HandheldPageBar } from "@/components/layout/handheld-page-bar";
import { usePageActions } from "@/components/layout/page-actions";
import { ActionMenuButton } from "@/components/ui/action-menu";
import { ReminderSheet } from "@/components/reminders/reminder-sheet";
import { ReminderModal } from "@/components/reminders/reminder-modal";
import { ReminderScheduleModal, type ReminderFormValue } from "@/components/reminders/reminder-schedule-modal";
import { RemindersTable, reminderStatusLabel } from "@/components/reminders/reminders-table";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-provider";
import { FilterChoices, FiltersButton, FilterSection, SearchField } from "@/components/ui/filters-popover";
import { Icon } from "@/components/ui/icon";
import { SelectionBar, SelectionBarSpacer } from "@/components/ui/selection-bar";
import { Tabs } from "@/components/ui/tabs";
import { notify } from "@/lib/notify";
import { ignoreReminderAction, saveReminderAction, sendReminderAction, sendRemindersBulkAction, undoIgnoreReminderAction } from "@/lib/reminders-actions";
import type { Reminder, ReminderClientOption, ReminderStatus } from "@/data/reminders";
import { deNom } from "@/lib/format";

type PeriodFilter = "current" | "next" | "all";
type StatusTab = "all" | ReminderStatus;
type SortOption = "date" | "client";

type RemindersViewProps = {
  /** Ouvrir sur les seules relances à faire, toutes dates. */
  dueOnly?: boolean;
  initialReminders: Reminder[];
  clientOptions: ReminderClientOption[];
  professionalSlug: string;
  messageTemplate: string;
};

function referenceDate() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
}

// Onglets de statut (refonte de décembre 2026) : ils remplacent les quatre
// grandes cartes chiffrées. Leurs compteurs se lisent sur les mêmes lignes
// que le tableau — recherche et période comprises, clients archivés exclus
// (getReminders les écarte déjà) : un compteur vaut toujours le nombre de
// lignes que l'onglet affiche. Avant, les cartes comptaient toutes les dates
// et les clients archivés, et ne tombaient jamais juste.
const statusTabs: Array<{ id: StatusTab; label: string }> = [
  { id: "all", label: "Toutes" },
  { id: "À relancer", label: "À relancer" },
  { id: "À venir", label: "À venir" },
  { id: "Rappel envoyé", label: "Envoyés" },
  { id: "RDV repris", label: "RDV repris" },
  { id: "Ignoré", label: "Ignorés" },
];

const periodOptions: Array<{ value: PeriodFilter; label: string }> = [
  { value: "current", label: "Ce mois-ci" },
  { value: "next", label: "Mois prochain" },
  { value: "all", label: "Toutes les dates" },
];

const sortOptions: Array<{ value: SortOption; label: string }> = [
  { value: "date", label: "Date du rappel" },
  { value: "client", label: "Client (A → Z)" },
];

export function RemindersView({ dueOnly = false, initialReminders, clientOptions, professionalSlug, messageTemplate }: RemindersViewProps) {
  const router = useRouter();
  const reminders = initialReminders;
  const [query, setQuery] = useState("");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>(dueOnly ? "all" : "current");
  const [statusTab, setStatusTab] = useState<StatusTab>(dueOnly ? "À relancer" : "all");
  const [sortBy, setSortBy] = useState<SortOption>("date");
  // Mode sélection : les cases n'apparaissent qu'après « Sélectionner ».
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeReminder, setActiveReminder] = useState<Reminder | null>(null);
  const [openedReminder, setOpenedReminder] = useState<Reminder | null>(null);
  const [scheduleReminder, setScheduleReminder] = useState<Reminder | "new" | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isBulkSending, setIsBulkSending] = useState(false);
  const bulkSendingRef = useRef(false);
  const confirm = useConfirm();

  // Recherche et période : la base commune des onglets et de leurs compteurs.
  const { inScope, overdueFromPreviousMonths } = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("fr-FR");
    const today = referenceDate();
    const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1, 12);
    const nextMonthDate = new Date(today.getFullYear(), today.getMonth() + 1, 1, 12);
    const isLateFromBefore = (reminder: Reminder) => reminder.status === "À relancer" && new Date(`${reminder.dueDate}T12:00:00`) < firstOfMonth;

    const rows = reminders.filter((reminder) => {
      const dueDate = new Date(`${reminder.dueDate}T12:00:00`);
      // Une relance traitée (envoyée, reprise, ignorée) compte aussi dans le
      // mois où elle l'a été (recette du 2026-12-15, QA-09) : envoyée
      // aujourd'hui, elle restait introuvable dans « Envoyés · Ce mois-ci »
      // quand elle était prévue en septembre.
      const handled = reminder.handledDate && reminder.status !== "À relancer" && reminder.status !== "À venir" ? new Date(`${reminder.handledDate}T12:00:00`) : null;
      const inMonth = (date: Date | null, month: Date) => date !== null && date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth();
      const matchesCurrentMonth = inMonth(dueDate, today) || inMonth(handled, today);
      const matchesNextMonth = inMonth(dueDate, nextMonthDate);
      // « Ce mois-ci » garde les relances en retard des mois précédents
      // (décision de Loïc, 2026-12-14) : elles restent à faire. Le compte en
      // est affiché sous les onglets, pour que ce ne soit pas une surprise.
      const lateFromBefore = isLateFromBefore(reminder);
      const matchesPeriod = periodFilter === "all"
        || (periodFilter === "current" && (matchesCurrentMonth || lateFromBefore))
        || (periodFilter === "next" && matchesNextMonth);
      const matchesQuery = !normalizedQuery
        || `${reminder.clientName} ${reminder.animalName}`.toLocaleLowerCase("fr-FR").includes(normalizedQuery);
      return matchesPeriod && matchesQuery;
    });
    const overdue = periodFilter === "current" ? rows.filter(isLateFromBefore).length : 0;
    return { inScope: rows, overdueFromPreviousMonths: overdue };
  }, [periodFilter, query, reminders]);

  const tabCounts = useMemo(() => {
    const counts = new Map<StatusTab, number>([["all", inScope.length]]);
    for (const reminder of inScope) counts.set(reminder.status, (counts.get(reminder.status) ?? 0) + 1);
    return counts;
  }, [inScope]);

  const filteredReminders = useMemo(() => {
    const rows = statusTab === "all" ? inScope : inScope.filter((reminder) => reminder.status === statusTab);
    if (sortBy === "client") return [...rows].sort((a, b) => a.clientName.localeCompare(b.clientName, "fr-FR"));
    return rows;
  }, [inScope, sortBy, statusTab]);

  // Jamais de sélection invisible : une ligne qui sort de la liste (onglet,
  // période, recherche) sort aussi de la sélection.
  const visibleIds = new Set(filteredReminders.map((reminder) => reminder.id));
  if (Array.from(selectedIds).some((id) => !visibleIds.has(id))) {
    setSelectedIds(new Set(Array.from(selectedIds).filter((id) => visibleIds.has(id))));
  }

  const dueCount = reminders.filter((reminder) => reminder.status === "À relancer").length;
  const selectedDueCount = reminders.filter((reminder) => selectedIds.has(reminder.id) && reminder.status === "À relancer").length;
  const activeFilterCount = periodFilter !== "current" ? 1 : 0;

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }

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

  // Envoi groupé (refonte, décembre 2026) : une confirmation qui donne le
  // nombre exact d'e-mails, et un verrou contre le double clic — le bouton
  // est grisé, et un second appel pendant l'envoi est ignoré. Le serveur ne
  // renvoie de toute façon jamais un rappel déjà envoyé (échéance atteinte et
  // statut ouvert seulement).
  async function markAsSent(ids: string[]) {
    if (bulkSendingRef.current) return;
    const dueIds = reminders.filter((reminder) => ids.includes(reminder.id) && reminder.status === "À relancer").map((reminder) => reminder.id);

    if (dueIds.length === 0) {
      notify.info("Aucun rappel arrivé à échéance parmi la sélection.");
      return;
    }

    const skipped = ids.length - dueIds.length;
    const plural = dueIds.length > 1;
    const confirmed = await confirm({
      title: `Envoyer ${dueIds.length} rappel${plural ? "s" : ""} ?`,
      message: `Un e-mail de rappel part à ${plural ? `chacun des ${dueIds.length} clients concernés` : "ce client"}, avec le message habituel.${skipped > 0 ? ` ${skipped} rappel${skipped > 1 ? "s" : ""} de la sélection ne ${skipped > 1 ? "sont" : "est"} pas à relancer et ne ${skipped > 1 ? "partiront" : "partira"} pas.` : ""}`,
      confirmLabel: `Envoyer ${dueIds.length} rappel${plural ? "s" : ""}`,
      destructive: false,
    });
    if (!confirmed) return;

    bulkSendingRef.current = true;
    setIsBulkSending(true);
    try {
      const result = await sendRemindersBulkAction(dueIds);
      exitSelectionMode();
      if (result.sentIds.length > 0) {
        notify.success(`${result.sentIds.length} rappel${result.sentIds.length > 1 ? "s ont" : " a"} été envoyé${result.sentIds.length > 1 ? "s" : ""}.`);
      }
      if (result.failedNames.length > 0) {
        notify.error(`Échec de l'envoi pour : ${result.failedNames.join(", ")}.`);
      }
      if (result.sentIds.length === 0 && result.failedNames.length === 0) {
        notify.info("Aucun rappel n’est parti : ils avaient déjà été traités.");
      }
      router.refresh();
    } catch {
      notify.error("L’envoi n’a pas pu aboutir. Vérifiez votre connexion puis réessayez.");
    } finally {
      bulkSendingRef.current = false;
      setIsBulkSending(false);
    }
  }

  async function sendSingleReminder(reminder: Reminder, message: string) {
    setIsSending(true);
    const result = await sendReminderAction(reminder.id, message);
    setIsSending(false);

    if (!result.ok) {
      notify.error(result.error);
      return;
    }

    notify.success(`Le rappel ${deNom(reminder.animalName)} a été envoyé à ${reminder.clientName}.`);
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

    // Pas de confirmation pour un geste réversible : « Annuler » dans le
    // message rend au rappel son statut d'avant.
    const previous = reminder.status === "Rappel envoyé" ? "SENT" : "OPEN";
    notify.success(`Le rappel ${deNom(reminder.animalName)} a été ignoré.`, {
      action: {
        label: "Annuler",
        onClick: async () => {
          const undo = await undoIgnoreReminderAction(reminder.id, previous);
          if (!undo.ok) {
            notify.error(undo.error);
            return;
          }
          notify.success(`Le rappel ${deNom(reminder.animalName)} est rétabli.`);
          router.refresh();
        },
      },
    });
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
    notify.success(value.id ? `Le rappel ${deNom(animal?.name ?? "l'animal")} a été modifié.` : `Le rappel ${deNom(animal?.name ?? "l'animal")} a été programmé.`);
    setScheduleReminder(null);
    router.refresh();
  }

  // Pas de toast ici : le filtre et la sélection changent visiblement à
  // l'écran (liste filtrée sur "À relancer", cases cochées), un message
  // supplémentaire ferait doublon.
  // « Lancer les rappels » : toutes les relances arrivées à échéance, quelle
  // que soit la date — elles sont sélectionnées, on n'a plus qu'à envoyer.
  function launchDueReminders() {
    const dueIds = reminders.filter((reminder) => reminder.status === "À relancer").map((reminder) => reminder.id);
    setQuery("");
    setPeriodFilter("all");
    setStatusTab("À relancer");
    setSelectionMode(true);
    setSelectedIds(new Set(dueIds));
  }

  const resultLabel = `${filteredReminders.length} rappel${filteredReminders.length > 1 ? "s" : ""}`;

  usePageActions([
    { id: "schedule-reminder", label: "Programmer une relance", icon: <BellPlus aria-hidden="true" className="h-[22px] w-[22px]" />, run: () => setScheduleReminder("new") },
  ]);

  return (
    <>
      <HandheldPageBar className="pl-4">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight text-animeo-dark">Relances</h1>
          {/* La période est rangée dans les filtres : elle se lit ici. */}
          <p className="truncate text-[13px] leading-tight text-animeo-muted" aria-live="polite">{resultLabel}, {periodOptions.find((option) => option.value === periodFilter)?.label.toLocaleLowerCase("fr-FR")}</p>
        </div>
        {selectionMode ? (
          <Button type="button" variant="ghost" active onClick={exitSelectionMode} className="shrink-0">Terminé</Button>
        ) : (
          <ActionMenuButton
            label="Plus d’actions sur les relances"
            variant="quiet"
            items={[{ label: "Sélectionner des rappels", icon: <ListChecks aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setSelectionMode(true), disabled: filteredReminders.length === 0 }]}
          />
        )}
      </HandheldPageBar>
      <div className="contents handheld:mb-3 handheld:mt-1 handheld:block handheld:[&_h1]:hidden handheld:[&_p]:hidden handheld:[&>header]:mb-0 handheld:[&>header]:gap-0">
      <PageHeader
        title="Relances"
        description="Les animaux à revoir et les rappels à envoyer."
        toolbarFrom="xl"
        toolbar={(
          <>
            <SearchField label="Rechercher un client ou un animal" value={query} onChange={setQuery} placeholder="Client ou animal" className="min-w-44 flex-1 basis-48 xl:max-w-xs handheld:max-w-none handheld:[&_input]:h-12 handheld:[&_input]:rounded-lg handheld:[&_input]:border-transparent handheld:[&_input]:text-base" />
            <FiltersButton
              handheldSheet
              activeCount={activeFilterCount}
              canReset={activeFilterCount > 0 || sortBy !== "date"}
              onReset={() => { setPeriodFilter("current"); setSortBy("date"); }}
              resultLabel={resultLabel}
            >
              <FilterSection title="Période">
                <FilterChoices name="relances-periode" value={periodFilter} onChange={setPeriodFilter} options={periodOptions} />
              </FilterSection>
              <FilterSection title="Trier par">
                <FilterChoices name="relances-tri" value={sortBy} onChange={setSortBy} options={sortOptions} />
              </FilterSection>
            </FiltersButton>
            <Button type="button" variant="secondary" onClick={() => setScheduleReminder("new")} aria-label="Programmer un rappel" icon={<Plus aria-hidden="true" className="h-4 w-4" />} className="whitespace-nowrap handheld:hidden">
              <span>Programmer<span className="max-2xl:hidden"> un rappel</span></span>
            </Button>
            <Button
              type="button"
              onClick={launchDueReminders}
              disabled={dueCount === 0}
              title={dueCount === 0 ? "Aucun rappel arrivé à échéance" : `Sélectionne les ${dueCount} rappels arrivés à échéance, toutes dates ; l’envoi se confirme ensuite.`}
              icon={<Icon name="send" className="h-4 w-4" />}
              className={`whitespace-nowrap max-sm:flex-1 max-sm:basis-full handheld:min-h-12 ${dueCount === 0 || selectionMode ? "handheld:hidden" : ""}`}
            >
              Lancer les rappels{dueCount > 0 ? ` (${dueCount})` : ""}
            </Button>
          </>
        )}
      />
      </div>

      {/* Même barre de sélection que Clients et la carte (2026-12-17). */}
      {selectionMode && selectedIds.size > 0 ? (
        <SelectionBar
          count={selectedIds.size}
          noun="rappel"
          detail={selectedDueCount !== selectedIds.size ? `${selectedDueCount} à envoyer` : undefined}
          onClear={() => setSelectedIds(new Set())}
          testId="reminders-selection-bar"
        >
          <Button type="button" onClick={() => markAsSent(Array.from(selectedIds))} disabled={isBulkSending || selectedDueCount === 0} icon={<Icon name="send" className="h-4 w-4" />}>
            {isBulkSending ? "Envoi…" : `Envoyer${selectedDueCount > 0 ? ` ${selectedDueCount} rappel${selectedDueCount > 1 ? "s" : ""}` : ""}`}
          </Button>
        </SelectionBar>
      ) : null}

      <section aria-label="Rappels" className="rounded-[var(--theme-card-radius,18px)] border border-animeo-border bg-animeo-surface handheld:overflow-hidden handheld:rounded-xl handheld:border-0">
        {/* Onglets de statut, puis le nombre de lignes et « Sélectionner ». */}
        <div className="flex flex-col gap-2 border-b border-animeo-border-soft px-3 pt-2 sm:flex-row sm:items-end sm:justify-between sm:gap-4 sm:px-4">
          <Tabs
            label="Statut des rappels"
            variant="underline"
            size="sm"
            value={statusTab}
            onChange={setStatusTab}
            className="min-w-0"
            tabs={statusTabs.map((tab) => ({
              id: tab.id,
              label: tab.label,
              count: tabCounts.get(tab.id) ?? 0,
              // Ce qui demande d'agir se repère sans couleur seule : un point
              // devant « À relancer », et son compteur.
              icon: tab.id === "À relancer" && (tabCounts.get(tab.id) ?? 0) > 0 ? <span aria-hidden="true" className="h-2 w-2 rounded-full bg-animeo-warning" /> : undefined,
            }))}
          />
          <div className="flex shrink-0 items-center justify-between gap-3 pb-2 sm:justify-end handheld:hidden">
            <p className="text-sm text-animeo-muted" aria-live="polite">
              <span className="font-semibold text-animeo-dark">{filteredReminders.length}</span> rappel{filteredReminders.length > 1 ? "s" : ""}
            </p>
            {/* Même bouton que la liste des clients : « Sélectionner », puis « Terminé ». */}
            {filteredReminders.length > 0 || selectionMode ? (
              <Button type="button" variant="ghost" active={selectionMode} aria-pressed={selectionMode} onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))} className="shrink-0">
                {selectionMode ? "Terminé" : "Sélectionner"}
              </Button>
            ) : null}
          </div>
        </div>

        {overdueFromPreviousMonths > 0 ? (
          <p className="border-b border-animeo-border-soft px-4 py-2 text-xs text-animeo-muted">
            Dont <span className="font-semibold text-animeo-warning">{overdueFromPreviousMonths} en retard</span> des mois précédents, gardé{overdueFromPreviousMonths > 1 ? "s" : ""} dans « Ce mois-ci » tant qu’ils ne sont pas traités.
          </p>
        ) : null}

        <RemindersTable
          reminders={filteredReminders}
          selectionMode={selectionMode}
          selectedIds={selectedIds}
          onToggleSelected={toggleSelected}
          onToggleAll={toggleAllVisible}
          onRemind={setActiveReminder}
          onEdit={setScheduleReminder}
          onIgnore={ignoreReminder}
          onOpen={setOpenedReminder}
        />
      </section>
      {selectionMode && selectedIds.size > 0 ? <SelectionBarSpacer /> : null}

      {openedReminder ? (
        <ReminderSheet reminder={openedReminder} statusLabel={reminderStatusLabel[openedReminder.status]} onClose={() => setOpenedReminder(null)} onRemind={setActiveReminder} onEdit={setScheduleReminder} onIgnore={ignoreReminder} />
      ) : null}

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
