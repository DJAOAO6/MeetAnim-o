"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Crosshair, List, Map as MapIcon, MapPin, Maximize2, Minimize2, Plus, TriangleAlert } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { ActionMenuButton, type ActionMenuItem } from "@/components/ui/action-menu";
import { useConfirm } from "@/components/ui/confirm-provider";
import { SectorMap } from "@/components/sectors/sector-map";
import { PlanInterventionModal, type PlanPrefill } from "@/components/sectors/plan-intervention-modal";
import { SectorModal } from "@/components/sectors/sector-modal";
import type { SectorPerimeter } from "@/lib/interventions";
import { archiveSectorAction, cancelInterventionAction, setInterventionPublishedAction, skipInterventionDateAction } from "@/lib/sectors-actions";
import {
  clientListInPerimeter, dateParts, hourLabel, longDateLabel, perimeterSummary, policyLabel,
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
  const [plan, setPlan] = useState<(PlanPrefill & { duplicate?: boolean }) | null>(null);
  const [sectorEdit, setSectorEdit] = useState<SectorView | "new" | null>(null);
  const [notice, setNotice] = useState<{ tone: "error" | "info"; text: string } | null>(null);

  const interventionsById = useMemo(() => new Map(data.interventions.map((item) => [item.id, item])), [data.interventions]);
  // Aucune sélection à l'arrivée, comme la Carte des clients : la carte
  // montre d'abord tous les secteurs ; une ligne s'ouvre à un geste.
  const [selection, setSelection] = useState<Selection>(null);

  const selectedOccurrence = selection?.type === "occurrence"
    ? [...data.upcoming, ...data.past].find((item) => item.interventionId === selection.interventionId && item.dateId === selection.dateId) ?? null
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

  const occurrences = showPast ? data.past : data.upcoming;
  const tabs = [
    { id: "interventions" as const, label: "Interventions planifiées", shortLabel: "Interventions", count: data.upcoming.length },
    { id: "sectors" as const, label: "Mes secteurs", shortLabel: "Secteurs", count: data.sectors.length },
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
      <IconButton variant="quiet" label={fullscreen ? "Quitter le plein écran" : "Plein écran"} aria-pressed={fullscreen} onClick={toggleFullscreen} tooltipSide="left" className="map-glass map-glass-button">
        {fullscreen ? <Minimize2 aria-hidden="true" className="h-5 w-5" /> : <Maximize2 aria-hidden="true" className="h-5 w-5" />}
      </IconButton>
    </div>
  );

  return (
    <div className="pb-40 md:pb-24 lg:pb-0">
      <PageHeader
        title="Secteurs d’intervention"
        description="Où vous allez, quand, et ce que vos clients peuvent réserver."
        toolbar={(
          <>
            <Tabs tabs={tabs} value={tab} onChange={(next) => { setTab(next); setPhoneMap(false); }} label="Secteurs d’intervention" idPrefix="secteurs" />
            <Button type="button" className="max-lg:hidden" icon={<CalendarPlus aria-hidden="true" className="h-4 w-4" />} onClick={() => setPlan({})}>Planifier une intervention</Button>
          </>
        )}
      />

      {notice ? (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`mb-4 rounded-lg border px-3.5 py-2.5 text-sm ${notice.tone === "error" ? "border-animeo-danger-border bg-animeo-danger-soft text-animeo-danger" : "border-animeo-border bg-animeo-surface text-animeo-dark"}`}>{notice.text}</p>
      ) : null}

      {/* Carte et liste dans un seul espace, comme la Carte des clients
          (maquette validée le 2026-12-19) : la fiche choisie s'ouvre dans la
          liste, jamais par-dessus la carte. */}
      <section
        ref={sectionRef}
        aria-label={tab === "interventions" ? "Carte et liste des interventions" : "Carte et liste des secteurs"}
        className={`flex flex-col overflow-hidden lg:flex-row lg:rounded-2xl lg:border lg:border-animeo-border lg:bg-animeo-surface lg:shadow-raised ${fullscreen ? "h-dvh bg-animeo-surface" : "lg:h-[max(34rem,calc(100dvh-var(--content-top)-6.25rem))]"}`}
      >
        <div className={`relative min-h-0 min-w-0 flex-1 ${phoneMap || fullscreen ? "" : "max-lg:hidden"}`}>
          <div className="h-[60dvh] min-h-[320px] lg:h-full">
            {wide || phoneMap ? (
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
          className={`flex min-h-0 flex-col lg:w-[360px] lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-animeo-border ${phoneMap ? "max-lg:mt-3" : ""}`}
        >
          <div role="tabpanel" id={`secteurs-panel-${tab}`} aria-labelledby={`secteurs-tab-${tab}`} className="lg:px-3 lg:pb-24">
            {tab === "interventions" ? (
              <section aria-label={showPast ? "Interventions passées" : "Interventions à venir"}>
                <div className="flex min-h-12 items-center justify-between gap-2 lg:px-1">
                  <h2 className="text-sm font-bold text-animeo-dark">{showPast ? "Passées" : "À venir"}</h2>
                  <button type="button" onClick={() => setShowPast((current) => !current)} className="min-h-11 text-sm font-semibold text-animeo underline-offset-2 hover:underline">
                    {showPast ? "Revenir aux interventions à venir" : "Voir les interventions passées"}
                  </button>
                </div>
                {occurrences.length === 0 ? (
                  <EmptyState
                    title={showPast ? "Aucune intervention ces deux derniers mois" : "Aucune intervention planifiée"}
                    text={showPast ? "Les interventions passées apparaissent ici." : "Planifiez un déplacement dans un secteur : ses créneaux s’ouvrent à domicile sur votre page de réservation."}
                    action={showPast ? null : <Button type="button" onClick={() => setPlan({})}>Planifier une intervention</Button>}
                  />
                ) : (
                  <ul className="space-y-2">
                    {(phoneMap && selectedOccurrence ? occurrences.filter((occurrence) => occurrence === selectedOccurrence) : occurrences).map((occurrence) => {
                      const item = interventionsById.get(occurrence.interventionId);
                      if (!item) return null;
                      const selected = selection?.type === "occurrence" && selection.interventionId === item.id && selection.dateId === occurrence.dateId;
                      return (
                        <li key={`${item.id}-${occurrence.dateId}`}>
                          <OccurrenceItem
                            item={item}
                            occurrence={occurrence}
                            selected={selected}
                            onSelect={() => setSelection(selected ? null : { type: "occurrence", interventionId: item.id, dateId: occurrence.dateId })}
                            clients={selected ? clientListInPerimeter(data.clients, item.perimeter) : []}
                            onEdit={() => setPlan({ intervention: item })}
                            menu={selected ? interventionMenu(item, occurrence.dateId) : []}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ) : (
              <section aria-label="Mes secteurs">
                <div className="flex min-h-12 items-center justify-between gap-2 lg:px-1">
                  <h2 className="text-sm font-bold text-animeo-dark">Mes secteurs</h2>
                  {data.sectors.length > 0 ? <Button type="button" size="sm" variant="secondary" icon={<Plus aria-hidden="true" className="h-4 w-4" />} onClick={() => setSectorEdit("new")}>Nouveau secteur</Button> : null}
                </div>
                {data.sectors.length === 0 ? (
                  <EmptyState title="Aucun secteur enregistré" text="Un secteur est un lieu et un rayon, ou les limites d’une commune, d’un département ou d’une région." action={<Button type="button" onClick={() => setSectorEdit("new")}>Nouveau secteur</Button>} />
                ) : (
                  <ul className="space-y-2">
                    {data.sectors.map((sector) => {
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

      {/* Téléphone : la carte et la planification sous le pouce. */}
      <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+72px)] z-30 flex gap-2 px-4 md:bottom-4 md:left-[120px] lg:hidden">
        <Button type="button" variant="secondary" className="flex-1 shadow-md" icon={phoneMap ? <List aria-hidden="true" className="h-4 w-4" /> : <MapIcon aria-hidden="true" className="h-4 w-4" />} onClick={() => setPhoneMap((current) => !current)}>
          {phoneMap ? "Voir la liste" : "Voir la carte"}
        </Button>
        <Button type="button" className="flex-1 shadow-md" icon={<CalendarPlus aria-hidden="true" className="h-4 w-4" />} onClick={() => setPlan({})}>Planifier</Button>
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

function countText(occurrence: OccurrenceView): string {
  if (occurrence.confirmed === 0 && occurrence.pending === 0) return "Aucun rendez-vous pour l’instant";
  const parts = [];
  if (occurrence.confirmed > 0) parts.push(`${occurrence.confirmed} rendez-vous`);
  if (occurrence.pending > 0) parts.push(`${occurrence.pending} demande${occurrence.pending > 1 ? "s" : ""} en attente`);
  return parts.join(" · ");
}

const itemFrame = (selected: boolean) => `rounded-xl border bg-animeo-surface transition ${selected ? "border-animeo shadow-sm" : "border-animeo-border hover:border-animeo-border-strong"}`;

/** Une intervention de la liste ; choisie, elle s'ouvre sur place. */
function OccurrenceItem({ item, occurrence, selected, onSelect, clients, onEdit, menu }: { item: InterventionView; occurrence: OccurrenceView; selected: boolean; onSelect: () => void; clients: ZoneClient[]; onEdit: () => void; menu: ActionMenuItem[] }) {
  return (
    <article className={itemFrame(selected)} data-testid={selected ? "intervention-card" : undefined}>
      <button type="button" onClick={onSelect} aria-pressed={selected} aria-expanded={selected} className="flex w-full gap-3 rounded-xl p-3 text-left">
        <DatePill dateId={occurrence.dateId} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-bold text-animeo-dark">{item.name}</span>
            {!item.published ? <span className="rounded-full bg-animeo-surface-alt px-2 py-0.5 text-xs font-semibold text-animeo-muted">Non publiée</span> : null}
          </span>
          <span className="mt-0.5 block text-sm text-animeo-muted">
            {hourLabel(item.start)} – {hourLabel(item.end)} · {perimeterSummary(item.perimeter)} · {policyLabel[item.policy]}
          </span>
          {item.outsideUsualArea ? (
            <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-animeo-warning"><TriangleAlert aria-hidden="true" className="h-3.5 w-3.5" />Hors de votre zone habituelle</span>
          ) : null}
          <span className="mt-1 block text-xs text-animeo-dark">{countText(occurrence)}</span>
        </span>
      </button>
      {selected ? (
        <div className="anim-fold border-t border-animeo-border-soft px-3 pb-3 pt-2">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
            <div><dt className="text-animeo-muted">Réservation</dt><dd className="font-semibold text-animeo-dark">{item.published ? policyLabel[item.policy] : "Non publiée"}</dd></div>
            <div><dt className="text-animeo-muted">Clients dans la zone</dt><dd className="font-semibold tabular-nums text-animeo-dark">{clients.length}</dd></div>
          </dl>
          <ZoneClientList clients={clients} />
          <div className="mt-2 flex items-center gap-2">
            <Link href={`/dashboard/agenda?date=${occurrence.dateId}`} className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-animeo-border-strong px-3 text-sm font-semibold text-animeo-dark transition hover:bg-animeo-surface-alt">Voir dans l’agenda</Link>
            <Button type="button" size="sm" className="flex-1" onClick={onEdit}>Modifier</Button>
            <ActionMenuButton label="Autres actions" items={menu} sheetTitle={item.name} />
          </div>
        </div>
      ) : null}
    </article>
  );
}

/** Un secteur de la liste ; choisi, il s'ouvre sur place. */
function SectorItem({ sector, selected, nextDateId, clients, onSelect, onPlan, menu }: { sector: SectorView; selected: boolean; nextDateId: string | null; clients: ZoneClient[]; onSelect: () => void; onPlan: () => void; menu: ActionMenuItem[] }) {
  return (
    <article className={itemFrame(selected)}>
      <div className="flex items-start gap-1 pr-1.5">
        <button type="button" onClick={onSelect} aria-pressed={selected} aria-expanded={selected} className="flex min-w-0 flex-1 items-start gap-3 rounded-xl p-3 text-left">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-animeo-soft text-animeo"><MapPin aria-hidden="true" className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-animeo-dark">{sector.name}</span>
            <span className="block text-sm text-animeo-muted">{perimeterSummary(sector.perimeter)} · {sector.clientCount} client{sector.clientCount > 1 ? "s" : ""}</span>
          </span>
        </button>
        <ActionMenuButton label={`Actions pour ${sector.name}`} items={menu} sheetTitle={sector.name} className="mt-1.5" />
      </div>
      {selected ? (
        <div className="anim-fold border-t border-animeo-border-soft px-3 pb-3 pt-2">
          <p className="text-sm text-animeo-dark">
            {nextDateId ? <>Prochaine intervention : <strong className="font-semibold">{longDateLabel(nextDateId, false).toLowerCase()}</strong></> : "Aucune intervention à venir"}
            {sector.upcomingCount > 1 ? <span className="text-animeo-muted"> · {sector.upcomingCount} à venir</span> : null}
          </p>
          <ZoneClientList clients={clients} />
          <div className="mt-2 flex">
            <Button type="button" size="sm" className="flex-1" onClick={onPlan}>Programmer ici</Button>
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
      <summary className="inline-flex min-h-10 cursor-pointer items-center font-semibold text-animeo">Voir les clients</summary>
      <ul className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-animeo-border">
        {clients.map((client) => (
          <li key={client.clientId} className="border-b border-animeo-border last:border-b-0">
            <Link href={`/dashboard/clients/${client.clientId}`} className="flex min-h-10 items-center px-3 text-animeo-dark transition hover:bg-animeo-surface-alt">{client.name}</Link>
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
    <ul className="map-glass flex flex-wrap gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-xs font-semibold text-animeo-dark" aria-label="Légende de la carte">
      {chosen ? <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-4 rounded-sm border-2 border-animeo-brand bg-animeo-brand/20" />Secteur choisi</li> : null}
      {others ? <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-4 rounded-sm border border-dashed border-animeo-muted" />{chosen ? "Autres secteurs" : "Vos secteurs"}</li> : null}
      {chosen ? <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-animeo-brand opacity-35" />Clients hors secteur</li> : null}
    </ul>
  );
}
