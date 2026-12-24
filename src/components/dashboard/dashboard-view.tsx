"use client";

import { useMemo, useState, type ReactNode } from "react";
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { AvailabilityStateProvider } from "@/components/availability/availability-state-provider";
import { AvailabilityStatusCard } from "@/components/availability/availability-status-card";
import { DashboardActivityChart } from "@/components/dashboard/dashboard-activity-chart";
import { DashboardActivitySummary } from "@/components/dashboard/dashboard-activity-summary";
import { DashboardAnimals } from "@/components/dashboard/dashboard-animals";
import { DashboardHandheldBar, DashboardHandheldOverview } from "@/components/dashboard/dashboard-handheld";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { DashboardNextTour } from "@/components/dashboard/dashboard-next-tour";
import { DashboardPlanning } from "@/components/dashboard/dashboard-planning";
import { DashboardRemindersCard } from "@/components/dashboard/dashboard-reminders-card";
import { DashboardRequestsCard } from "@/components/dashboard/dashboard-requests-card";
import { DashboardStats } from "@/components/dashboard/dashboard-stats";
import { DashboardWidgetBoundary } from "@/components/dashboard/dashboard-widget-boundary";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { SaveStatus, type SaveState } from "@/components/ui/save-status";
import { SortableBlock } from "@/components/ui/sortable-block";
import {
  DASHBOARD_SPANS,
  spanLabels,
  widgetDefinition,
  type DashboardWidgetId,
  type DashboardWidgetPreference,
  type DashboardWidgetSpan,
} from "@/data/dashboard-widgets";
import { notify } from "@/lib/notify";
import { resetDashboardLayoutAction, saveDashboardLayoutAction } from "@/lib/dashboard-layout-actions";
import type { DashboardOverviewData } from "@/lib/dashboard-overview";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { hasModule } from "@/lib/modules";

type DashboardViewProps = DashboardOverviewData & {
  initialLayout: DashboardWidgetPreference[];
  /**
   * Le mode personnalisation s'ouvre depuis Paramètres › Personnalisation,
   * qui renvoie ici avec ?personnaliser=1 : le réglage vit avec les autres
   * réglages, et le tableau de bord du quotidien n'est pas encombré d'un
   * bouton d'édition permanent. L'édition, elle, reste sur le vrai tableau
   * de bord — on déplace ses blocs là où on les regarde.
   */
  startEditing?: boolean;
};

/** Blocs que la journée au doigt montre déjà, en haut de l'accueil. */
const HANDHELD_OVERVIEW = new Set<DashboardWidgetId>(["planning", "requests", "reminders"]);

/**
 * Largeur réelle d'un bloc selon l'écran.
 *
 * La grille fait douze colonnes, mais la largeur choisie ne s'applique
 * pleinement qu'à partir de xl. C'est une question de place réelle, pas de
 * principe : à 768 px, barre latérale déployée, le contenu ne fait que 452 px,
 * et deux blocs côte à côte y tombent à 214 px — « Ouvert aujourd'hui » n'y
 * tient même pas. Tout se met donc en pleine largeur jusqu'à lg, en moitiés
 * jusqu'à xl, et seulement ensuite au tiers ou au quart.
 *
 * L'ordre choisi par l'utilisateur, lui, est respecté à toutes les largeurs :
 * c'est lui qui porte l'intention.
 */
const spanClassName: Record<DashboardWidgetSpan, string> = {
  3: "md:col-span-12 lg:col-span-6 xl:col-span-3",
  4: "md:col-span-12 lg:col-span-6 xl:col-span-4",
  6: "md:col-span-12 lg:col-span-6",
  8: "md:col-span-12 xl:col-span-8",
  9: "md:col-span-12 xl:col-span-9",
  12: "md:col-span-12",
};

/**
 * Tablette couchée : les blocs vont par moitiés. Un bloc resté seul sur sa
 * rangée prend toute la largeur au lieu de laisser un trou à côté de lui.
 */
function loneHalves(widgets: DashboardWidgetPreference[]): Set<DashboardWidgetId> {
  const lone = new Set<DashboardWidgetId>();
  let open: DashboardWidgetId | null = null;
  for (const widget of widgets) {
    if (HANDHELD_OVERVIEW.has(widget.id)) continue;
    if (widget.span <= 6) open = open ? null : widget.id;
    else {
      if (open) lone.add(open);
      open = null;
    }
  }
  if (open) lone.add(open);
  return lone;
}

export function DashboardView({ clients, firstVisits, tours, zones, tourAppointments, reminders, practiceMode, cabinetAvailable, homeAvailable, availability, departure, initialLayout, startEditing = false }: DashboardViewProps) {
  const [layout, setLayout] = useState(initialLayout);
  const [editing, setEditing] = useState(startEditing);
  // Disposition d'avant l'entrée en édition : « Annuler » doit la restituer
  // exactement, y compris après plusieurs déplacements.
  const [snapshot, setSnapshot] = useState(initialLayout);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [confirmingReset, setConfirmingReset] = useState(false);

  const widgetContent = useMemo<Record<DashboardWidgetId, ReactNode>>(() => ({
    availabilityCabinet: <AvailabilityStatusCard mode="cabinet" />,
    availabilityHome: <AvailabilityStatusCard mode="home" />,
    stats: <DashboardStats firstVisits={firstVisits} />,
    planning: <DashboardPlanning departure={departure} />,
    activityChart: <DashboardActivityChart />,
    nextTour: <DashboardNextTour tours={tours} zones={zones} tourAppointments={tourAppointments} />,
    animals: <DashboardAnimals />,
    activitySummary: <DashboardActivitySummary clients={clients} />,
    reminders: <DashboardRemindersCard reminders={reminders} />,
    requests: <DashboardRequestsCard />,
  }), [clients, firstVisits, tours, zones, tourAppointments, reminders, departure]);

  // Souris : quelques pixels avant de déplacer, pour ne pas confondre avec un
  // clic. Doigt : appui maintenu, même règle que l'agenda — le défilement de
  // la page reste prioritaire. Clavier : déplacement aux flèches.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 400, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Un bloc « Ouverture du cabinet » n'a rien à dire à qui n'a pas de
  // cabinet : il ne s'affiche pas, et ne traîne pas non plus dans la liste
  // des blocs masqués, où on pourrait le rajouter.
  // Même règle pour les blocs d'un module que l'espace n'a pas.
  const modules = useCurrentUser()?.modules ?? [];
  const practiced = (widget: DashboardWidgetPreference) =>
    widget.id === "availabilityCabinet" ? hasCabinet(practiceMode)
      : widget.id === "availabilityHome" ? visitsHomes(practiceMode)
        : widget.id === "nextTour" ? hasModule(modules, "TOURS")
          : widget.id === "reminders" ? hasModule(modules, "REMINDERS")
            : true;
  const visibleWidgets = layout.filter((widget) => widget.visible && practiced(widget));
  const alone = editing ? new Set<DashboardWidgetId>() : loneHalves(visibleWidgets);
  const hiddenWidgets = layout.filter((widget) => !widget.visible && practiced(widget));

  function updateWidget(id: DashboardWidgetId, change: Partial<DashboardWidgetPreference>) {
    setLayout((current) => current.map((widget) => (widget.id === id ? { ...widget, ...change } : widget)));
    setSaveState("dirty");
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setLayout((current) => {
      const from = current.findIndex((widget) => widget.id === active.id);
      const to = current.findIndex((widget) => widget.id === over.id);
      if (from === -1 || to === -1) return current;
      return arrayMove(current, from, to);
    });
    setSaveState("dirty");
  }

  async function save() {
    setSaveState("saving");
    const result = await saveDashboardLayoutAction(layout);
    if (!result.ok) { setSaveState("error"); notify.error(result.error); return; }
    setLayout(result.layout);
    setSnapshot(result.layout);
    setSaveState("saved");
    setEditing(false);
    // Le bandeau de personnalisation disparaît en quittant le mode édition :
    // sans ce message, la confirmation partirait avec lui et on ne saurait
    // pas si la disposition a bien été enregistrée.
    notify.success("Disposition de l’accueil enregistrée.");
  }

  function cancel() {
    setLayout(snapshot);
    setSaveState("idle");
    setEditing(false);
  }

  /**
   * Retour à la disposition d'origine. Confirmé : le travail de
   * personnalisation disparaît, et rien ne permettrait de le retrouver.
   */
  async function reset() {
    setConfirmingReset(false);
    setSaveState("saving");
    const result = await resetDashboardLayoutAction();
    if (!result.ok) { setSaveState("error"); notify.error(result.error); return; }
    setLayout(result.layout);
    setSnapshot(result.layout);
    setSaveState("saved");
    notify.success("Disposition d’origine rétablie.");
  }

  const grid = (
    // items-stretch (par défaut) plutôt qu'items-start : les cartes d'une même
    // rangée prennent la hauteur de la plus haute, et leurs pieds s'alignent.
    // Un seul écart, celui de --dashboard-gap, partout.
    <div className="grid grid-cols-1 gap-[var(--dashboard-gap)] md:grid-cols-12" data-testid="dashboard-grid">
      {visibleWidgets.map((widget) => {
        const definition = widgetDefinition(widget.id);
        if (!definition) return null;
        return (
          <SortableBlock
            key={widget.id}
            id={widget.id}
            editing={editing}
            label={definition.label}
            className={`${spanClassName[widget.span]} ${!editing && HANDHELD_OVERVIEW.has(widget.id) ? "handheld:hidden" : ""} ${alone.has(widget.id) ? "handheld:lg:col-span-12!" : ""}`}
            toolbar={
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1 rounded-xl bg-animeo-surface px-2 py-1 shadow-sm" role="group" aria-label={`Largeur du bloc ${definition.label}`}>
                  {DASHBOARD_SPANS.map((span) => (
                    <button
                      key={span}
                      type="button"
                      disabled={span < definition.minSpan}
                      aria-pressed={widget.span === span}
                      // Le glyphe seul (« ⅔ ») ne se prononce pas : le nom
                      // accessible porte la largeur en toutes lettres.
                      aria-label={spanLabels[span].long}
                      onClick={() => updateWidget(widget.id, { span })}
                      title={spanLabels[span].long}
                      className={`min-h-7 min-w-7 rounded-lg text-xs font-black transition disabled:opacity-30 ${widget.span === span ? "bg-animeo text-white" : "text-animeo-muted hover:bg-animeo-bg"}`}
                    >
                      <span aria-hidden="true">{spanLabels[span].short}</span>
                    </button>
                  ))}
                </div>
                <Button type="button" variant="secondary" onClick={() => updateWidget(widget.id, { visible: false })}>
                  Masquer
                </Button>
              </div>
            }
          >
            {/* h-full sur l'enveloppe : sans elle, la carte ne peut pas
                s'étirer à la hauteur de sa rangée. */}
            <div className="h-full">
              <DashboardWidgetBoundary label={definition.label}>
                {widgetContent[widget.id]}
              </DashboardWidgetBoundary>
            </div>
          </SortableBlock>
        );
      })}
    </div>
  );

  return (
    // Les deux cartes d'ouverture partagent un même état : une fermeture
    // « Tout fermer » saisie depuis l'une doit se voir sur l'autre.
    <AvailabilityStateProvider cabinetAvailable={cabinetAvailable} homeAvailable={homeAvailable} practiceMode={practiceMode} availability={availability}>
      {/* Au doigt : la barre de la page, puis la journée. Les blocs qu'elle
          reprend (planning, demandes, relances) s'effacent plus bas. */}
      <DashboardHandheldBar />
      <DashboardHandheldOverview reminders={visibleWidgets.some((widget) => widget.id === "reminders") ? reminders : null} planning={visibleWidgets.some((widget) => widget.id === "planning") ? <DashboardPlanning departure={departure} /> : null} />
      <DashboardHeader />

      {editing ? (
        <div className="mb-[var(--dashboard-gap)] flex flex-col gap-3 rounded-2xl border border-dashed border-animeo-border-strong p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-black text-animeo-dark">Personnalisation en cours</p>
            <p className="mt-0.5 text-xs text-animeo-muted">Déplacez les blocs par leur poignée, changez leur largeur ou masquez-les.</p>
            <SaveStatus state={saveState} className="mt-2" />
          </div>
          <div className="flex flex-wrap gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
            <Button variant="secondary" onClick={() => setConfirmingReset(true)}>Tout remettre d’origine</Button>
            <Button variant="secondary" onClick={cancel}>Annuler</Button>
            <Button onClick={save} disabled={saveState === "saving"}>
              {saveState === "saving" ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </div>
        </div>
      ) : null}

      {editing ? (
        <DndContext id="dashboard-widgets" sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToWindowEdges]} onDragEnd={handleDragEnd}>
          <SortableContext items={visibleWidgets.map((widget) => widget.id)} strategy={rectSortingStrategy}>
            {grid}
          </SortableContext>
        </DndContext>
      ) : (
        grid
      )}

      {editing ? (
        <section className="mt-8 rounded-xl border border-dashed border-animeo-border-strong p-5">
          <h2 className="text-sm font-medium text-animeo-muted">Ajouter un bloc</h2>
          {hiddenWidgets.length === 0 ? (
            <p className="mt-3 text-sm text-animeo-muted">Tous les blocs disponibles sont déjà affichés.</p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {hiddenWidgets.map((widget) => {
                const definition = widgetDefinition(widget.id);
                if (!definition) return null;
                return (
                  <li key={widget.id} className="flex items-start justify-between gap-3 rounded-2xl bg-animeo-surface p-4">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-animeo-dark">{definition.label}</p>
                      <p className="mt-1 text-xs text-animeo-muted">{definition.description}</p>
                    </div>
                    <Button onClick={() => updateWidget(widget.id, { visible: true })}>Ajouter</Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {confirmingReset ? (
        <ConfirmModal
          title="Remettre la disposition d’origine ?"
          message="L’ordre, les largeurs et les blocs masqués que vous avez choisis seront effacés, et l’accueil retrouvera sa disposition initiale. Vous pourrez toujours le repersonnaliser ensuite."
          confirmLabel="Tout remettre d’origine"
          onConfirm={reset}
          onClose={() => setConfirmingReset(false)}
        />
      ) : null}

      {visibleWidgets.length === 0 && !editing ? (
        <div className="rounded-xl border border-dashed border-animeo-border-strong p-10 text-center">
          <p className="text-sm font-extrabold text-animeo-dark">Votre accueil est vide.</p>
          <p className="mt-1 text-sm text-animeo-muted">Ajoutez les blocs qui vous sont utiles depuis Paramètres › Personnalisation.</p>
        </div>
      ) : null}
    </AvailabilityStateProvider>
  );
}
