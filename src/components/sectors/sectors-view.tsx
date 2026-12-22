"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, CalendarRange, ChevronDown, Crosshair, EyeOff, List, Lock, Map as MapIcon, MapPin, Maximize2, Minimize2, Plus, Repeat, Star, TriangleAlert } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { HandheldPageBar } from "@/components/layout/handheld-page-bar";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { usePageActions } from "@/components/layout/page-actions";
import { ActionMenuButton, type ActionMenuItem } from "@/components/ui/action-menu";
import { useTablet } from "@/components/ui/use-handheld";
import { useConfirm } from "@/components/ui/confirm-provider";
import { SectorMap } from "@/components/sectors/sector-map";
import { PlanInterventionModal, type PlanPrefill } from "@/components/sectors/plan-intervention-modal";
import { SectorModal } from "@/components/sectors/sector-modal";
import type { SectorPerimeter } from "@/lib/interventions";
import { archiveSectorAction, cancelInterventionAction, setInterventionPublishedAction, skipInterventionDateAction } from "@/lib/sectors-actions";
import {
  clientListInPerimeter, dateParts, groupByIntervention, hourLabel, longDateLabel, perimeterSummary, policyHint, policyLabel, recurrenceSentence,
  type InterventionView, type OccurrenceView, type SectorsPageData, type SectorView,
} from "@/lib/sectors-shared";

type Tab = "interventions" | "sectors";

const WIDE_QUERY = "(min-width: 1024px)";
function subscribeWide(onChange: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
/** Écran large : la carte est à côté de la liste. Dessous, elle ne se monte qu'à la demande (une carte cachée, de taille nulle, ne se cadre pas). */
function useIsWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE_QUERY).matches, () => false);
}
type Selection = { type: "occurrence"; interventionId: string; dateId: string } | { type: "sector"; id: string } | null;

export function SectorsView({ data }: { data: SectorsPageData }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>("interventions");
  const [showPast, setShowPast] = useState(false);
  const [phoneMap, setPhoneMap] = useState(false);
  const wide = useIsWide();
  // Tablette au doigt : la carte et la liste ensemble, quelle que soit la largeur.
  const tablet = useTablet();
  const [plan, setPlan] = useState<(PlanPrefill & { duplicate?: boolean }) | null>(null);
  const [sectorEdit, setSectorEdit] = useState<SectorView | "new" | null>(null);
  const [notice, setNotice] = useState<{ tone: "error" | "info"; text: string } | null>(null);

  const interventionsById = useMemo(() => new Map(data.interventions.map((item) => [item.id, item])), [data.interventions]);
  // Aucune sélection à l'arrivée, comme la Carte des clients : la carte
  // montre d'abord tous les secteurs ; une ligne s'ouvre à un geste.
  const [selection, setSelection] = useState<Selection>(null);

  const upcomingGroups = useMemo(() => groupByIntervention(data.upcoming, data.interventions), [data.upcoming, data.interventions]);
  const pastGroups = useMemo(() => groupByIntervention(data.past, data.interventions), [data.past, data.interventions]);
  const groups = showPast ? pastGroups : upcomingGroups;

  const selectedGroup = selection?.type === "occurrence" ? groups.find((group) => group.item.id === selection.interventionId) ?? null : null;
  // La date choisie vient d'être retirée : la fiche reste ouverte sur la suivante.
  const selectedOccurrence = selection?.type === "occurrence" && selectedGroup
    ? selectedGroup.occurrences.find((occurrence) => occurrence.dateId === selection.dateId) ?? selectedGroup.occurrences[0]
    : null;
  const selectedIntervention = selectedOccurrence ? interventionsById.get(selectedOccurrence.interventionId) ?? null : null;
  const selectedSector = selection?.type === "sector" ? data.sectors.find((sector) => sector.id === selection.id) ?? null : null;
  const focus: SectorPerimeter | null = selectedIntervention?.perimeter ?? selectedSector?.perimeter ?? null;

  const others = useMemo(() => data.sectors
    .filter((sector) => sector.id !== selectedSector?.id && sector.id !== selectedIntervention?.sectorId)
    .map((sector) => ({ id: sector.id, name: sector.name, perimeter: sector.perimeter })), [data.sectors, selectedSector, selectedIntervention]);

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, success?: string) {
    setNotice(null);
    try {
      const result = await action();
      if (!result.ok) setNotice({ tone: "error", text: result.error || "L’action n’a pas abouti." });
      else {
        if (success) setNotice({ tone: "info", text: success });
        router.refresh();
      }
    } catch {
      setNotice({ tone: "error", text: "L’action n’a pas abouti. Vérifiez votre connexion et réessayez." });
    }
  }

  function interventionMenu(item: InterventionView, dateId: string): ActionMenuItem[] {
    const items: ActionMenuItem[] = [
      item.published
        ? { label: "Retirer de la réservation en ligne", onSelect: () => run(() => setInterventionPublishedAction(item.id, false), "L’intervention n’est plus proposée en ligne.") }
        : { label: "Publier", onSelect: () => run(() => setInterventionPublishedAction(item.id, true), "L’intervention est proposée en ligne.") },
      { label: "Dupliquer", onSelect: () => setPlan({ intervention: item, duplicate: true }) },
    ];
    if (item.recurrence !== "Une seule fois") {
      items.push({
        label: "Retirer cette date",
        destructive: true,
        onSelect: async () => {
          if (!(await confirm({ title: "Retirer cette date ?", message: `L’intervention du ${longDateLabel(dateId, false).toLowerCase()} est retirée ; les autres dates restent. Les rendez-vous déjà pris ce jour-là sont gardés.`, confirmLabel: "Retirer la date", destructive: true }))) return;
          await run(() => skipInterventionDateAction(item.id, dateId), "La date est retirée.");
        },
      });
    }
    items.push({
      label: "Annuler l’intervention",
      destructive: true,
      onSelect: async () => {
        const message = item.recurrence === "Une seule fois"
          ? "L’intervention est annulée. Les rendez-vous déjà pris sont gardés : prévenez les clients si besoin."
          : "Toutes les dates à venir sont annulées. Les rendez-vous déjà pris sont gardés : prévenez les clients si besoin.";
        if (!(await confirm({ title: "Annuler l’intervention ?", message, confirmLabel: "Annuler l’intervention", cancelLabel: "Garder", destructive: true }))) return;
        await run(() => cancelInterventionAction(item.id), "L’intervention est annulée.");
        setSelection(null);
      },
    });
    return items;
  }

  async function deleteSector(sector: SectorView) {
    const planned = data.interventions.filter((item) => item.sectorId === sector.id).length;
    const message = planned > 0
      ? `Ses ${planned} intervention${planned > 1 ? "s" : ""} programmée${planned > 1 ? "s" : ""} ${planned > 1 ? "sont annulées" : "est annulée"} et ne ${planned > 1 ? "sont" : "est"} plus proposée${planned > 1 ? "s" : ""} en ligne. Les rendez-vous déjà pris sont gardés : prévenez les clients si besoin.`
      : "Le secteur disparaît de la liste. Les rendez-vous passés gardent leur historique.";
    if (!(await confirm({ title: `Supprimer « ${sector.name} » ?`, message, confirmLabel: "Supprimer le secteur", cancelLabel: "Garder", destructive: true }))) return;
    await run(() => archiveSectorAction(sector.id), "Le secteur est supprimé.");
    if (selection?.type === "sector" && selection.id === sector.id) setSelection(null);
  }

  usePageActions([
    { id: "plan-intervention", label: "Planifier une intervention", icon: <CalendarRange aria-hidden="true" className="h-[22px] w-[22px]" />, run: () => setPlan({}) },
  ]);

  const tabs = [
    { id: "interventions" as const, label: "Interventions", count: upcomingGroups.length },
    { id: "sectors" as const, label: "Mes secteurs", count: data.sectors.length },
  ];

  const sectionRef = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [recenterKey, setRecenterKey] = useState(0);
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === sectionRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void sectionRef.current?.requestFullscreen?.();
  }

  const mapControls = (
    <div className="flex flex-col gap-2">
      {focus ? (
        <IconButton variant="quiet" label="Recentrer sur le secteur" onClick={() => setRecenterKey((key) => key + 1)} tooltipSide="left" className="map-glass map-glass-button">
          <Crosshair aria-hidden="true" className="h-5 w-5" />
        </IconButton>
      ) : null}
      {/* Pas de plein écran au téléphone : la carte l'occupe déjà, et l'iPhone ne le permet pas. */}
      <span className="max-md:hidden">
      <IconButton variant="quiet" label={fullscreen ? "Quitter le plein écran" : "Plein écran"} aria-pressed={fullscreen} onClick={toggleFullscreen} tooltipSide="left" className="map-glass map-glass-button">
        {fullscreen ? <Minimize2 aria-hidden="true" className="h-5 w-5" /> : <Maximize2 aria-hidden="true" className="h-5 w-5" />}
      </IconButton>
      </span>
    </div>
  );

  return (
    <div className="md:pb-24 lg:pb-0 handheld:pb-0 md:handheld:-mb-24">
      <HandheldPageBar className="pl-4">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight text-animeo-dark">Secteurs<span className="max-[359px]:sr-only"> d’intervention</span></h1>
        </div>
        {/* Téléphone : la carte ou la liste, l'une après l'autre. */}
        <Button type="button" variant="secondary" className="shrink-0 md:hidden" aria-label={phoneMap ? "Voir la liste" : "Voir la carte"} icon={phoneMap ? <List aria-hidden="true" className="h-4 w-4" /> : <MapIcon aria-hidden="true" className="h-4 w-4" />} onClick={() => setPhoneMap((current) => !current)}>
          {phoneMap ? "Liste" : "Carte"}
        </Button>
      </HandheldPageBar>
      <div className="contents handheld:hidden">
      <PageHeader
        title="Secteurs d’intervention"
        description="Où vous allez, quand, et ce que vos clients peuvent réserver."
        toolbar={(
          <Button type="button" className="max-lg:hidden handheld:hidden" icon={<CalendarPlus aria-hidden="true" className="h-4 w-4" />} onClick={() => setPlan({})}>Planifier une intervention</Button>
        )}
      />
      </div>

      {notice ? (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`mb-4 rounded-lg border px-3.5 py-2.5 text-sm ${notice.tone === "error" ? "border-animeo-danger-border bg-animeo-danger-soft text-animeo-danger" : "border-animeo-border bg-animeo-surface text-animeo-dark"}`}>{notice.text}</p>
      ) : null}

      {/* Carte et liste dans un seul espace, comme la Carte des clients
          (maquette validée le 2026-12-19) : la fiche choisie s'ouvre dans la
          liste, jamais par-dessus la carte. Les onglets coiffent la liste
          qu'ils changent (maquette du 2026-12-22) ; sous 1024 px, ils passent
          au-dessus de la carte. */}
      <section
        ref={sectionRef}
        aria-label={tab === "interventions" ? "Carte et liste des interventions" : "Carte et liste des secteurs"}
        className={`flex flex-col overflow-hidden max-lg:-mt-4 handheld:mt-0! lg:flex-row lg:rounded-2xl lg:border lg:border-animeo-border lg:bg-animeo-surface lg:shadow-raised ${fullscreen ? "h-dvh bg-animeo-surface" : "lg:h-[max(34rem,calc(100dvh-var(--content-top)-6.25rem))] md:handheld:h-[max(34rem,calc(100dvh-var(--page-bar-h)-1.5rem))]!"}`}
      >
        <div className={`relative min-h-0 min-w-0 flex-1 max-lg:order-2 ${phoneMap || fullscreen ? "max-lg:mt-3" : "max-lg:hidden md:handheld:block!"} md:handheld:max-lg:mt-3 md:handheld:max-lg:h-[44%] md:handheld:max-lg:flex-none`}>
          <div className={`min-h-[320px] lg:h-full ${focus ? "h-[50dvh]" : "h-[calc(100dvh-19.5rem)] max-md:h-[max(18rem,calc(100dvh-var(--page-bar-h)-var(--bottom-nav-top)-10rem))]"} md:handheld:h-full`}>
            {wide || phoneMap || tablet ? (
              <SectorMap
                focus={focus}
                others={others}
                clients={data.clients}
                summaries={data.summaries}
                cabinet={data.cabinet}
                heightClassName="h-full"
                frameClassName={wide ? "" : "rounded-2xl border border-animeo-border"}
                controls={mapControls}
                bottomOverlay={focus || others.length > 0 ? <Legend chosen={Boolean(focus)} others={others.length > 0} /> : null}
                recenterKey={recenterKey}
              />
            ) : null}
          </div>
        </div>

        <aside
          aria-label={tab === "interventions" ? "Interventions" : "Mes secteurs"}
          className="flex min-h-0 flex-col max-lg:contents lg:w-[360px] lg:shrink-0 lg:border-l lg:border-animeo-border"
        >
          <div className="shrink-0 border-b border-animeo-border max-lg:order-1">
            <Tabs tabs={tabs} value={tab} onChange={(next) => { setTab(next); setPhoneMap(false); }} label="Secteurs d’intervention" idPrefix="secteurs" variant="underline" stretch />
          </div>
          {/* Carte seule sur téléphone : la liste ne dépasse pas derrière les boutons du bas. */}
          <div role="tabpanel" id={`secteurs-panel-${tab}`} aria-labelledby={`secteurs-tab-${tab}`} className={`max-lg:order-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-3 lg:pb-24 md:handheld:min-h-0 md:handheld:flex-1 md:handheld:overflow-y-auto md:handheld:pb-24 ${phoneMap && !focus ? "max-lg:hidden" : ""}`}>
            {tab === "interventions" ? (
              <section aria-label={showPast ? "Interventions passées" : "Interventions à venir"}>
                <div className="flex min-h-12 items-center justify-between gap-2 lg:px-1">
                  <h2 className="text-sm font-bold text-animeo-dark">{showPast ? "Passées" : "À venir"}</h2>
                  <button type="button" onClick={() => { setShowPast((current) => !current); setSelection(null); }} className="min-h-11 text-sm font-semibold text-animeo underline-offset-2 hover:underline">
                    {showPast ? "Revenir à venir" : "Voir les passées"}
                  </button>
                </div>
                {groups.length === 0 ? (
                  <EmptyState
                    title={showPast ? "Aucune intervention ces deux derniers mois" : "Aucune intervention planifiée"}
                    text={showPast ? "Les interventions passées apparaissent ici." : "Planifiez un déplacement dans un secteur : ses créneaux s’ouvrent à domicile sur votre page de réservation."}
                    action={showPast ? null : <p className="hidden text-sm font-semibold text-animeo-dark handheld:block">Appuyez sur « + » pour planifier.</p>}
                  />
                ) : (
                  <ul className="space-y-2">
                    {(phoneMap && selectedIntervention ? groups.filter((group) => group.item === selectedIntervention) : groups).map(({ item, occurrences }) => {
                      const chosen = item === selectedIntervention ? selectedOccurrence : null;
                      return (
                        <li key={item.id}>
                          <InterventionItem
                            item={item}
                            occurrences={occurrences}
                            chosen={chosen}
                            past={showPast}
                            onSelect={() => setSelection(chosen ? null : { type: "occurrence", interventionId: item.id, dateId: occurrences[0].dateId })}
                            onPick={(dateId) => setSelection({ type: "occurrence", interventionId: item.id, dateId })}
                            clients={chosen ? clientListInPerimeter(data.clients, item.perimeter) : []}
                            onEdit={() => setPlan({ intervention: item })}
                            menu={chosen ? interventionMenu(item, chosen.dateId) : []}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ) : (
              <section aria-label="Mes secteurs">
                <h2 className="sr-only">Mes secteurs</h2>
                {data.sectors.length > 0 ? <Button type="button" variant="secondary" className="my-3 w-full" icon={<Plus aria-hidden="true" className="h-4 w-4" />} onClick={() => setSectorEdit("new")}>Nouveau secteur</Button> : <div className="h-3" />}
                {data.sectors.length === 0 ? (
                  <EmptyState title="Aucun secteur enregistré" text="Un secteur est un lieu et un rayon, ou les limites d’une commune, d’un département ou d’une région." action={<Button type="button" onClick={() => setSectorEdit("new")}>Nouveau secteur</Button>} />
                ) : (
                  <ul className="space-y-2">
                    {(phoneMap && selectedSector ? [selectedSector] : data.sectors).map((sector) => {
                      const selected = selection?.type === "sector" && selection.id === sector.id;
                      return (
                        <li key={sector.id}>
                          <SectorItem
                            sector={sector}
                            selected={selected}
                            nextDateId={data.upcoming.find((occurrence) => interventionsById.get(occurrence.interventionId)?.sectorId === sector.id)?.dateId ?? null}
                            clients={selected ? clientListInPerimeter(data.clients, sector.perimeter) : []}
                            onSelect={() => setSelection(selected ? null : { type: "sector", id: sector.id })}
                            onPlan={() => setPlan({ sectorId: sector.id })}
                            menu={[
                              { label: "Modifier", onSelect: () => setSectorEdit(sector) },
                              { label: "Supprimer le secteur", destructive: true, onSelect: () => deleteSector(sector) },
                            ]}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
          </div>
        </aside>
      </section>

      {/* Fenêtre étroite à la souris. Au doigt : la barre du haut et le « + ». */}
      <div className="pointer-events-none fixed inset-x-0 z-30 flex gap-2 px-4 md:bottom-4 md:left-[120px] lg:hidden handheld:hidden">
        <Button type="button" variant="secondary" className="pointer-events-auto flex-1 shadow-md" icon={phoneMap ? <List aria-hidden="true" className="h-4 w-4" /> : <MapIcon aria-hidden="true" className="h-4 w-4" />} onClick={() => setPhoneMap((current) => !current)}>
          {phoneMap ? "Voir la liste" : "Voir la carte"}
        </Button>
        <Button type="button" className="pointer-events-auto flex-1 shadow-md" icon={<CalendarPlus aria-hidden="true" className="h-4 w-4" />} onClick={() => setPlan({})}>Planifier</Button>
      </div>

      {plan ? (
        <PlanInterventionModal sectors={data.sectors} clients={data.clients} cabinet={data.cabinet} prefill={plan} duplicate={plan.duplicate} onClose={() => setPlan(null)} />
      ) : null}
      {sectorEdit ? (
        <SectorModal
          sector={sectorEdit === "new" ? null : sectorEdit}
          interventions={sectorEdit === "new" ? [] : data.interventions.filter((item) => item.sectorId === sectorEdit.id)}
          upcoming={data.upcoming}
          clients={data.clients}
          cabinet={data.cabinet}
          onClose={() => setSectorEdit(null)}
        />
      ) : null}
    </div>
  );
}

function DatePill({ dateId }: { dateId: string }) {
  const parts = dateParts(dateId);
  return (
    <span className="flex w-12 shrink-0 flex-col items-center rounded-lg bg-animeo-soft py-1.5 text-animeo-dark">
      <span className="text-[11px] font-semibold leading-none">{parts.weekday}</span>
      <span className="text-lg font-bold leading-tight tabular-nums">{parts.day}</span>
      <span className="text-[11px] leading-none text-animeo-muted">{parts.month}</span>
    </span>
  );
}

function countText(confirmed: number, pending: number): string {
  if (confirmed === 0 && pending === 0) return "Aucun rendez-vous pour l’instant";
  const parts = [];
  if (confirmed > 0) parts.push(`${confirmed} rendez-vous`);
  if (pending > 0) parts.push(confirmed > 0 ? `${pending} en attente` : `${pending} demande${pending > 1 ? "s" : ""} en attente`);
  return parts.join(" · ");
}

const itemFrame = (selected: boolean) => `rounded-xl border bg-animeo-surface transition ${selected ? "border-animeo shadow-sm" : "border-animeo-border hover:border-animeo-border-strong"}`;

/** Qui peut réserver : l'information la plus utile de la fiche, jamais dans la ligne grise. */
function BookingBadge({ item }: { item: InterventionView }) {
  const base = "inline-flex min-h-6 items-center gap-1.5 rounded-full border px-2 text-xs font-semibold";
  if (!item.published) return <span className={`${base} border-transparent bg-animeo-soft text-animeo-dark`}><EyeOff aria-hidden="true" className="h-3.5 w-3.5" />Non publiée</span>;
  if (item.policy === "EXCLUSIVE") return <span className={`${base} border-transparent bg-place-sector-soft text-place-sector-text`}><Lock aria-hidden="true" className="h-3.5 w-3.5" />{policyLabel.EXCLUSIVE}</span>;
  return <span className={`${base} border-place-sector/50 text-place-sector-text`}><Star aria-hidden="true" className="h-3.5 w-3.5" />{policyLabel.PRIORITY}</span>;
}

/** Au-delà, les dates suivantes attendent derrière « + N dates ». */
const DATES_SHOWN = 6;

/** Les dates d'une intervention répétée ; les actions de la fiche portent sur la date choisie. */
function DateGrid({ occurrences, chosen, past, onPick }: { occurrences: OccurrenceView[]; chosen: OccurrenceView; past: boolean; onPick: (dateId: string) => void }) {
  const [all, setAll] = useState(false);
  const cut = !all && occurrences.length > DATES_SHOWN;
  const shown = cut ? occurrences.slice(0, DATES_SHOWN - 1) : occurrences;
  return (
    <div className="mt-3">
      <h3 className="text-sm font-bold text-animeo-dark">{past ? "Dates passées" : "Prochaines dates"}</h3>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {shown.map((occurrence) => {
          const active = occurrence.dateId === chosen.dateId;
          const busy = occurrence.confirmed + occurrence.pending > 0;
          const parts = dateParts(occurrence.dateId);
          return (
            <button
              key={occurrence.dateId}
              type="button"
              aria-pressed={active}
              aria-label={`${longDateLabel(occurrence.dateId, false)}, ${countText(occurrence.confirmed, occurrence.pending).toLowerCase()}`}
              onClick={() => onPick(occurrence.dateId)}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-1 text-[13px] font-semibold tabular-nums text-animeo-dark transition ${active ? "border-animeo bg-animeo-brand/15" : "border-animeo-border hover:bg-animeo-surface-alt"}`}
            >
              {parts.day} {parts.month}
              {busy ? <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-animeo-brand" /> : null}
            </button>
          );
        })}
        {cut ? <button type="button" onClick={() => setAll(true)} className="min-h-11 rounded-lg text-[13px] font-semibold text-animeo transition hover:bg-animeo-surface-alt">+ {occurrences.length - shown.length} dates</button> : null}
      </div>
      <p className="mt-2 text-sm text-animeo-dark" aria-live="polite"><strong className="font-semibold">{longDateLabel(chosen.dateId, false)}</strong> : {countText(chosen.confirmed, chosen.pending).toLowerCase()}</p>
    </div>
  );
}

/** Une intervention de la liste, une seule fiche même répétée ; choisie, elle s'ouvre sur place. */
function InterventionItem({ item, occurrences, chosen, past, onSelect, onPick, clients, onEdit, menu }: { item: InterventionView; occurrences: OccurrenceView[]; chosen: OccurrenceView | null; past: boolean; onSelect: () => void; onPick: (dateId: string) => void; clients: ZoneClient[]; onEdit: () => void; menu: ActionMenuItem[] }) {
  const selected = chosen !== null;
  const recurrence = recurrenceSentence(item);
  const confirmed = occurrences.reduce((sum, occurrence) => sum + occurrence.confirmed, 0);
  const pending = occurrences.reduce((sum, occurrence) => sum + occurrence.pending, 0);
  return (
    <article className={itemFrame(selected)} data-testid={selected ? "intervention-card" : undefined}>
      <button type="button" onClick={onSelect} aria-expanded={selected} className="flex w-full items-start gap-3 rounded-xl p-3 text-left">
        <DatePill dateId={occurrences[0].dateId} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-animeo-dark">{item.name}</span>
          <span className="mt-0.5 block text-sm text-animeo-muted">{hourLabel(item.start)} – {hourLabel(item.end)} · {perimeterSummary(item.perimeter)}</span>
          <span className="mt-1.5 flex"><BookingBadge item={item} /></span>
          {recurrence ? (
            <span className="mt-1.5 flex items-center gap-1.5 text-sm text-animeo-dark"><Repeat aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{recurrence} · {occurrences.length} date{occurrences.length > 1 ? "s" : ""}</span>
          ) : null}
          {item.outsideUsualArea ? (
            <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-animeo-warning"><TriangleAlert aria-hidden="true" className="h-3.5 w-3.5" />Hors de votre zone habituelle</span>
          ) : null}
          <span className={`mt-1 block text-[13px] ${confirmed + pending > 0 ? "font-semibold text-animeo-dark" : "text-animeo-muted"}`}>{countText(confirmed, pending)}</span>
        </span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-animeo-muted transition-transform ${selected ? "rotate-180" : ""}`} />
      </button>
      {chosen ? (
        <div className="anim-fold border-t border-animeo-border-soft px-3 pb-3 pt-3">
          <p className="text-sm text-animeo-muted">{item.published ? policyHint[item.policy] : "Cette intervention n’est pas proposée en ligne."}</p>
          {occurrences.length > 1 ? <DateGrid occurrences={occurrences} chosen={chosen} past={past} onPick={onPick} /> : null}
          <ZoneClientList clients={clients} />
          <div className="mt-3 flex items-center gap-2">
            <Link href={`/dashboard/agenda?date=${chosen.dateId}`} className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-animeo-border-strong px-3 text-sm font-semibold text-animeo-dark transition hover:bg-animeo-surface-alt">Voir l’agenda</Link>
            <Button type="button" variant="secondary" className="flex-1" onClick={onEdit}>Modifier</Button>
            <ActionMenuButton label="Autres actions" items={menu} sheetTitle={item.name} />
          </div>
        </div>
      ) : null}
    </article>
  );
}

/** Un secteur de la liste ; choisi, il s'ouvre sur place. */
function SectorItem({ sector, selected, nextDateId, clients, onSelect, onPlan, menu }: { sector: SectorView; selected: boolean; nextDateId: string | null; clients: ZoneClient[]; onSelect: () => void; onPlan: () => void; menu: ActionMenuItem[] }) {
  const next = nextDateId ? dateParts(nextDateId) : null;
  return (
    <article className={itemFrame(selected)}>
      <div className="flex items-start gap-1 pr-1.5">
        <button type="button" onClick={onSelect} aria-pressed={selected} aria-expanded={selected} className="flex min-w-0 flex-1 items-start gap-3 rounded-xl p-3 text-left">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-animeo-soft text-animeo"><MapPin aria-hidden="true" className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-animeo-dark">{sector.name}</span>
            <span className="block text-sm text-animeo-muted">{perimeterSummary(sector.perimeter)} · {sector.clientCount} client{sector.clientCount > 1 ? "s" : ""}</span>
            <span className="mt-0.5 block text-[13px] text-animeo-dark">{next ? `Prochaine : ${next.weekday.toLowerCase()} ${next.day} ${next.month}` : "Aucune intervention à venir"}{sector.upcomingCount > 1 ? <span className="text-animeo-muted"> · {sector.upcomingCount} dates</span> : null}</span>
          </span>
        </button>
        <ActionMenuButton label={`Actions pour ${sector.name}`} items={menu} sheetTitle={sector.name} className="mt-1.5" />
      </div>
      {selected ? (
        <div className="anim-fold border-t border-animeo-border-soft px-3 pb-3 pt-2">
          <ZoneClientList clients={clients} />
          <div className="mt-2 flex">
            <Button type="button" size="sm" className="flex-1 handheld:min-h-11" onClick={onPlan}>Programmer ici</Button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

type ZoneClient = { clientId: string; name: string };

function ZoneClientList({ clients }: { clients: ZoneClient[] }) {
  if (clients.length === 0) return null;
  return (
    <details className="mt-2 text-sm">
      <summary className="inline-flex min-h-10 handheld:min-h-11 cursor-pointer items-center font-semibold text-animeo">{clients.length > 1 ? `Voir les ${clients.length} clients du secteur` : "Voir le client du secteur"}</summary>
      <ul className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-animeo-border">
        {clients.map((client) => (
          <li key={client.clientId} className="border-b border-animeo-border last:border-b-0">
            <Link href={`/dashboard/clients/${client.clientId}`} className="flex min-h-10 handheld:min-h-11 items-center px-3 text-animeo-dark transition hover:bg-animeo-surface-alt">{client.name}</Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

function EmptyState({ title, text, action }: { title: string; text: string; action: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-animeo-border-strong bg-animeo-surface px-5 py-8 text-center">
      <p className="text-sm font-bold text-animeo-dark">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-animeo-muted">{text}</p>
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

function Legend({ chosen, others }: { chosen: boolean; others: boolean }) {
  return (
    <ul className="map-glass handheld:mb-2.5 flex flex-wrap gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-xs font-semibold text-animeo-dark" aria-label="Légende de la carte">
      {chosen ? <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-4 rounded-sm border-2 border-animeo-brand bg-animeo-brand/20" />Secteur choisi</li> : null}
      {others ? <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-4 rounded-sm border border-dashed border-animeo-muted" />{chosen ? "Autres secteurs" : "Vos secteurs"}</li> : null}
      {chosen ? <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-animeo-brand opacity-35" />Clients hors secteur</li> : null}
    </ul>
  );
}
