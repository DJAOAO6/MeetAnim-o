"use client";

import { CancelAppointmentDialog } from "@/components/appointments/visit-dialogs";
import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useRouter } from "next/navigation";
import { Building2, CalendarDays, CalendarPlus, History, House, List, Search } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { FilterChoices, FiltersButton, FilterSection } from "@/components/ui/filters-popover";
import { useBackToClose } from "@/lib/overlay-history";
import { DayGroups, RequestsBlock, type RowAction } from "@/components/appointments/manager-rows";
import { VISIBLE_REQUESTS, defaultManagerView, isHistory, listGroups, pendingRequests, type ManagerTab, type ManagerView } from "@/components/appointments/manager-view";
import { AppointmentDetailsPanel, type DetailsAction } from "@/components/appointments/appointment-details-panel";
import { useAppointmentActions } from "@/components/appointments/use-appointment-actions";
import { dateId, referenceDate } from "@/components/dashboard/dashboard-date";
import type { Appointment, AppointmentStatus } from "@/data/appointments";
import { notify } from "@/lib/notify";
import { deNom } from "@/lib/format";

/** Bornes de « tout l'historique » : bien au-delà de toute donnée réelle. */
const HISTORY_START = "2000-01-01";
const HISTORY_END = "2100-12-31";

/** L'onglet où se trouve un rendez-vous : À venir (demande ou à venir) ou Historique. */
function tabOf(appointment: Appointment | undefined, todayId: string): ManagerTab {
  return appointment && isHistory(appointment, todayId) ? "history" : "upcoming";
}

/** De quoi remplir la hauteur de la fenêtre, avec de la marge. */
const FIRST_ROWS = 12;

/**
 * Fenêtre « Gestion des rendez-vous » (chantier 8, maquettes 1, 3, 4, 6, 8).
 *
 * En haut, les demandes à traiter, dans un bloc orange, quelle que soit leur
 * date ; dessous, les rendez-vous groupés par jour. La fiche ne s'ouvre que
 * sur un clic dans la liste : sans sélection, la liste prend toute la
 * largeur. Sous 1100 px, la fiche couvre la liste, avec « Retour à la liste ».
 */
export function AppointmentsManagerModal({ appointments, initialSelectedId, initialView, pendingOnly = false, onViewChange, onClose, onCreate, onEdit, onDuplicate, onStatusChange }: {
  appointments: Appointment[];
  initialSelectedId: string | null;
  /** Onglet, lieu et recherche à retrouver au retour de « Modifier » ou « Dupliquer ». */
  initialView: ManagerView | null;
  /** Ouvrir sur les demandes en attente : le bloc déplié en entier. */
  pendingOnly?: boolean;
  onViewChange: (view: ManagerView) => void;
  onClose: () => void;
  onCreate: () => void;
  onEdit: (appointment: Appointment) => void;
  onDuplicate: (appointment: Appointment) => void;
  onStatusChange: (appointment: Appointment, status: AppointmentStatus) => Promise<void>;
}) {
  const router = useRouter();
  const { ensureRange } = useAppointments();
  const [todayId] = useState(() => dateId(referenceDate()));
  const [view, setView] = useState<ManagerView>(() => initialView ?? {
    ...defaultManagerView,
    tab: tabOf(appointments.find((appointment) => appointment.id === initialSelectedId), todayId),
  });
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [expanded, setExpanded] = useState(pendingOnly);
  const [confirming, setConfirming] = useState<Appointment | null>(null);
  const actions = useAppointmentActions(() => setSelectedId(null));
  const rows = useRef(new Map<string, HTMLElement>());
  // La fenêtre s'ouvre avec les lignes visibles, le reste de la liste suit :
  // des centaines de rendez-vous retardaient sinon son apparition.
  const [rowLimit, setRowLimit] = useState(FIRST_ROWS);
  useEffect(() => {
    const timer = window.setTimeout(() => startTransition(() => setRowLimit(Infinity)), 160);
    return () => window.clearTimeout(timer);
  }, []);

  function changeView(change: Partial<ManagerView>) {
    setView((current) => {
      const next = { ...current, ...change };
      onViewChange(next);
      return next;
    });
  }
  const changeViewRef = useRef(changeView);
  useEffect(() => { changeViewRef.current = changeView; });

  // À venir : toutes les dates à venir (une demande dans cinq semaines doit
  // apparaître) ; Historique : tout le passé, chargé quand on l'ouvre.
  useEffect(() => {
    if (view.tab === "upcoming") void ensureRange(todayId, HISTORY_END);
    else void ensureRange(HISTORY_START, todayId);
  }, [ensureRange, todayId, view.tab]);

  const requests = useMemo(() => pendingRequests(appointments, view), [appointments, view]);
  const groups = useMemo(() => listGroups(appointments, view, todayId), [appointments, view, todayId]);
  const selected = appointments.find((appointment) => appointment.id === selectedId) ?? null;


  // Une demande sélectionnée derrière « Voir les N autres » : le bloc se déplie.
  const selectedIndex = requests.findIndex((request) => request.id === selectedId);
  const blockExpanded = expanded || selectedIndex >= VISIBLE_REQUESTS;

  // Arrivée sur un rendez-vous précis (cloche, accueil, chien, recherche) :
  // sa ligne vient au centre de la liste, une seule fois. Tant qu'elle n'est
  // pas dans la liste (chargement d'une date lointaine), on attend.
  const pendingScroll = useRef<string | null>(initialSelectedId);
  useEffect(() => {
    const id = pendingScroll.current;
    const element = id ? rows.current.get(id) : undefined;
    if (!element) return;
    pendingScroll.current = null;
    // Sans glissement : la liste ne défile pas sous les yeux à l'ouverture.
    element.scrollIntoView({ block: "center" });
  }, [appointments, view, blockExpanded, rowLimit]);

  // Rendez-vous absent de ce qui est chargé : on charge tout, puis on décide.
  // Toujours absent : il n'existe plus, la fenêtre s'ouvre normalement.
  const appointmentsRef = useRef(appointments);
  useEffect(() => { appointmentsRef.current = appointments; });
  const [initiallyMissing] = useState(() => initialSelectedId !== null && !appointments.some((appointment) => appointment.id === initialSelectedId));
  useEffect(() => {
    if (!initiallyMissing || !initialSelectedId) return;
    let active = true;
    void ensureRange(HISTORY_START, HISTORY_END).then(() => {
      // Une image plus tard : le temps que la liste reçoive ce qui vient d'arriver.
      requestAnimationFrame(() => {
        if (!active) return;
        const found = appointmentsRef.current.find((appointment) => appointment.id === initialSelectedId);
        if (!found) {
          notify.info("Cette demande n’existe plus.");
          pendingScroll.current = null;
          setSelectedId((current) => (current === initialSelectedId ? null : current));
          return;
        }
        if (tabOf(found, todayId) === "history") changeViewRef.current({ tab: "history" });
      });
    });
    return () => { active = false; };
  }, [ensureRange, initialSelectedId, initiallyMissing, todayId]);

  function rowRef(id: string) {
    return (element: HTMLElement | null) => {
      if (element) rows.current.set(id, element);
      else rows.current.delete(id);
    };
  }

  function closeDetails() {
    const id = selectedId;
    // Une demande ouverte derrière « Voir les N autres » : le bloc reste
    // déplié, sinon sa ligne disparaîtrait au moment d'y revenir.
    if (selectedIndex >= VISIBLE_REQUESTS) setExpanded(true);
    setSelectedId(null);
    // Le focus revient sur la ligne d'où la fiche était partie.
    // preventScroll : sinon le navigateur fait défiler la fenêtre elle-même
    // (overflow: hidden), qui reste décalée vers le haut.
    requestAnimationFrame(() => {
      const button = rows.current.get(id ?? "")?.querySelector<HTMLElement>("[data-row-button]");
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: "nearest" });
    });
  }

  // Échap ferme d'abord la fiche, puis la fenêtre (qui le gère elle-même).
  // En capture sur le document, avant le piège de focus de la fenêtre : le
  // geste ne dépend pas de l'endroit où se trouve le focus. Un menu ouvert
  // ou une fenêtre posée par-dessus (confirmation) garde son propre Échap.
  const closeDetailsRef = useRef(closeDetails);
  useEffect(() => { closeDetailsRef.current = closeDetails; });
  const hasSelection = selected !== null;
  // Le retour du téléphone ramène à la liste avant de fermer la fenêtre.
  useBackToClose(closeDetails, hasSelection);
  useEffect(() => {
    if (!hasSelection) return;
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[role="menu"]:not([inert])')) return;
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (!dialogs[dialogs.length - 1]?.querySelector("[data-manager-root]")) return;
      event.stopPropagation();
      closeDetailsRef.current();
    }
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [hasSelection]);

  function showOnAgenda(appointment: Appointment) {
    onClose();
    router.push(`/dashboard/agenda?rdv=${appointment.id}`);
  }

  async function handleAction(action: DetailsAction, appointment: Appointment) {
    if (action === "agenda") { showOnAgenda(appointment); return; }
    if (action === "edit") { onEdit(appointment); return; }
    if (action === "duplicate") { onDuplicate(appointment); return; }
    if (action === "confirm") { await onStatusChange(appointment, "confirmed"); return; }
    // Refuser une demande : confirmé par onStatusChange (useConfirmCancellation).
    if (action === "decline") { await onStatusChange(appointment, "cancelled"); return; }
    if (action === "reschedule") {
      notify.info("Choisissez le nouvel horaire puis enregistrez : le client reçoit la proposition.");
      onEdit(appointment);
      return;
    }
    // « Terminé » écrit la consultation au dossier et propose un rappel.
    if (action === "complete") { await actions.complete(appointment); return; }
    if (action === "cancel" || action === "absent") { setConfirming(appointment); return; }
    // Quitter la fenêtre pour une fiche : la navigation ferme le centre de gestion.
    if (action === "openClient" && appointment.clientId) {
      onClose();
      router.push(`/dashboard/clients/${appointment.clientId}`);
    }
    if (action === "openMap" && appointment.mapHref) {
      onClose();
      router.push(appointment.mapHref);
    }
    if (action === "openAnimal" && appointment.clientId && appointment.animalId) {
      onClose();
      router.push(`/dashboard/clients/${appointment.clientId}?animal=${appointment.animalId}`);
    }
  }

  function handleRowAction(action: RowAction, appointment: Appointment) {
    // « Choisir l'horaire » : la fiche, avec les horaires proposés en haut.
    if (action === "choose") { setSelectedId(appointment.id); return; }
    void handleAction(action, appointment);
  }

  const searching = view.search.trim() !== "" || view.place !== "all";
  const listEmpty = groups.length === 0;

  return (
    <>
      <Modal
        title="Gestion des rendez-vous"
        description="Demandes à traiter, rendez-vous à venir et historique."
        onClose={onClose}
        size="manager"
        mobile="fullscreen"
        fill
        bare
        headerAction={(
          <Button type="button" onClick={onCreate} icon={<CalendarPlus aria-hidden="true" className="h-4 w-4" />} className="max-sm:hidden handheld:hidden">
            Nouveau rendez-vous
          </Button>
        )}
        headerActionOnPhone="hidden"
      >
        <div data-manager-root className="flex h-full min-h-0 flex-col">
          <div className={`flex shrink-0 flex-wrap items-center gap-3 border-b border-animeo-border-soft px-4 pb-4 pt-1 sm:px-6 ${selected ? "max-[1099px]:hidden md:handheld:flex!" : ""}`}>
            <Segmented
              label="Période"
              className="order-1 max-sm:w-full"
              value={view.tab}
              onChange={(tab) => { changeView({ tab }); setSelectedId(null); }}
              options={[
                { value: "upcoming", label: "À venir", icon: <CalendarDays aria-hidden="true" className="h-4 w-4" /> },
                { value: "history", label: "Historique", icon: <History aria-hidden="true" className="h-4 w-4" /> },
              ]}
            />
            <label className="relative order-3 basis-full max-sm:min-w-0 max-sm:flex-1 max-sm:basis-0 min-[820px]:order-2 min-[820px]:min-w-44 min-[820px]:flex-1 min-[820px]:basis-0">
              <span className="sr-only">Rechercher un client ou un animal</span>
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-animeo-muted" />
              <input
                type="search"
                value={view.search}
                onChange={(event) => changeView({ search: event.target.value })}
                placeholder="Client ou animal"
                className="h-11 w-full rounded-xl border border-animeo-border-strong bg-animeo-surface pl-10 pr-3 text-sm text-animeo-dark outline-none transition placeholder:text-animeo-subtle focus:border-animeo"
              />
            </label>
            {/* Téléphone : le lieu dans les filtres, comme dans les autres listes. */}
            <FiltersButton handheldSheet className="order-4 sm:hidden" activeCount={view.place === "all" ? 0 : 1} onReset={() => changeView({ place: "all" })}>
              <FilterSection title="Lieu">
                <FilterChoices name="gestion-lieu" value={view.place} onChange={(place) => changeView({ place })} options={[{ value: "all", label: "Tous" }, { value: "cabinet", label: "Cabinet" }, { value: "home", label: "Domicile" }]} />
              </FilterSection>
            </FiltersButton>
            <Segmented
              label="Lieu"
              className="order-2 ml-auto max-sm:hidden min-[820px]:order-3 min-[820px]:ml-0"
              value={view.place}
              onChange={(place) => changeView({ place })}
              options={[
                { value: "all", label: "Tous", icon: <List aria-hidden="true" className="h-4 w-4" /> },
                { value: "cabinet", label: "Cabinet", icon: <Building2 aria-hidden="true" className="h-4 w-4" /> },
                { value: "home", label: "Domicile", icon: <House aria-hidden="true" className="h-4 w-4" /> },
              ]}
            />
          </div>

          <div className="flex min-h-0 flex-1">
            <div className={`min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 ${selected ? "max-[1099px]:hidden md:handheld:block!" : ""}`}>
              <div className="grid gap-6">
                {view.tab === "upcoming" ? (
                  <RequestsBlock
                    requests={requests}
                    selectedId={selectedId}
                    expanded={blockExpanded}
                    onExpand={() => setExpanded(true)}
                    onSelect={(appointment) => setSelectedId(appointment.id)}
                    onAction={handleRowAction}
                    rowRef={rowRef}
                  />
                ) : null}
                {listEmpty ? (
                  <p className="px-1 py-6 text-center text-sm text-animeo-muted">
                    {searching ? "Aucun rendez-vous ne correspond à cette recherche." : view.tab === "upcoming" ? "Aucun rendez-vous à venir." : "Aucun rendez-vous passé."}
                  </p>
                ) : (
                  <DayGroups groups={groups} limit={rowLimit} selectedId={selectedId} onSelect={(appointment) => setSelectedId(appointment.id)} onAgenda={showOnAgenda} rowRef={rowRef} />
                )}
              </div>
            </div>

            {selected ? (
              <aside aria-label={`Rendez-vous ${deNom(selected.animalName)}`} className="flex min-h-0 w-full flex-col md:handheld:max-[1099px]:w-[48%] md:handheld:max-[1099px]:shrink-0 md:handheld:max-[1099px]:border-l md:handheld:max-[1099px]:border-animeo-border-soft min-[1100px]:w-[400px] min-[1100px]:shrink-0 min-[1100px]:border-l min-[1100px]:border-animeo-border-soft">
                <AppointmentDetailsPanel
                  key={selected.id}
                  appointment={selected}
                  onClose={closeDetails}
                  onLeave={onClose}
                  onAction={(action) => handleAction(action, selected)}
                  actions={actions}
                />
              </aside>
            ) : null}
          </div>
        </div>
      </Modal>

      {actions.reminderDialog}

      {confirming ? (
        <CancelAppointmentDialog
          appointment={confirming}
          title={confirming.status === "completed" ? "Client absent ?" : "Annuler ce rendez-vous ?"}
          message={`Le rendez-vous ${deNom(confirming.animalName)} (${confirming.clientName}) du ${formatShortDate(confirming.date)} à ${confirming.start} passera en « Annulé ». ${confirming.status === "completed" ? "Sa consultation sera retirée du dossier de l’animal." : "Il restera dans l’historique, et le créneau redeviendra libre."}`}
          confirmLabel="Annuler le rendez-vous"
          onCancelled={() => {}}
          onClose={() => setConfirming(null)}
        />
      ) : null}
    </>
  );
}

/** Boutons à bascule (aria-pressed) : onglets de période et filtre de lieu. */
function Segmented<T extends string>({ label, value, options, onChange, className = "" }: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string; icon: React.ReactNode }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`flex gap-1 rounded-xl bg-animeo-bg p-1 ${className}`}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`inline-flex min-h-11 flex-1 sm:min-h-10 handheld:min-h-11! items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-sm font-semibold transition outline-none focus-visible:ring-2 focus-visible:ring-animeo ${active ? "bg-animeo-surface text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"}`}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function formatShortDate(dateId: string): string {
  const [year, month, day] = dateId.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" }).format(new Date(year, month - 1, day, 12));
}

