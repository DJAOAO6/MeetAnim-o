"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Map as MapIcon, List, MapPin, Trash2, TriangleAlert } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { CloseButton } from "@/components/ui/close-button";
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
  const firstOccurrence = data.upcoming[0];
  // La fiche posée sur la carte se ferme (croix, clic sur la carte, Échap)
  // sans perdre la sélection ; choisir une ligne la rouvre.
  const [cardClosed, setCardClosed] = useState(false);
  const [selection, setSelectionState] = useState<Selection>(firstOccurrence ? { type: "occurrence", interventionId: firstOccurrence.interventionId, dateId: firstOccurrence.dateId } : data.sectors[0] ? { type: "sector", id: data.sectors[0].id } : null);
  const setSelection = (next: Selection) => { setSelectionState(next); setCardClosed(false); };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented) setCardClosed(true); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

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

  const detail = selectedIntervention && selectedOccurrence ? (
    <OccurrenceCard
      intervention={selectedIntervention}
      occurrence={selectedOccurrence}
      clients={clientListInPerimeter(data.clients, selectedIntervention.perimeter)}
      onEdit={() => setPlan({ intervention: selectedIntervention })}
      menu={interventionMenu(selectedIntervention, selectedOccurrence.dateId)}
      onClose={wide ? () => setCardClosed(true) : undefined}
    />
  ) : selectedSector ? (
    <SectorCard sector={selectedSector} clients={clientListInPerimeter(data.clients, selectedSector.perimeter)} onPlan={() => setPlan({ sectorId: selectedSector.id })} onEdit={() => setSectorEdit(selectedSector)} onClose={wide ? () => setCardClosed(true) : undefined} />
  ) : null;

  return (
    <div className="pb-40 md:pb-24 lg:pb-0">
      <PageHeader
        title="Secteurs d’intervention"
        description="Planifiez vos déplacements et proposez des rendez-vous dans les secteurs où vous intervenez."
        toolbar={<Button type="button" className="max-lg:hidden" icon={<CalendarPlus aria-hidden="true" className="h-4 w-4" />} onClick={() => setPlan({})}>Planifier une intervention</Button>}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={tabs} value={tab} onChange={(next) => { setTab(next); setPhoneMap(false); }} label="Secteurs d’intervention" idPrefix="secteurs" />
        {tab === "sectors" ? <Button type="button" variant="secondary" onClick={() => setSectorEdit("new")}>Nouveau secteur</Button> : null}
      </div>

      {notice ? (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`mb-4 rounded-lg border px-3.5 py-2.5 text-sm ${notice.tone === "error" ? "border-animeo-danger-border bg-animeo-danger-soft text-animeo-danger" : "border-animeo-border bg-animeo-surface text-animeo-dark"}`}>{notice.text}</p>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(340px,420px)_minmax(0,1fr)]">
        <div className={`min-w-0 ${phoneMap ? "max-lg:hidden" : ""}`} role="tabpanel" id={`secteurs-panel-${tab}`} aria-labelledby={`secteurs-tab-${tab}`}>
          {tab === "interventions" ? (
            <section aria-label={showPast ? "Interventions passées" : "Interventions à venir"}>
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-animeo-muted">{showPast ? "Passées" : "À venir"}</h2>
              {occurrences.length === 0 ? (
                <EmptyState
                  title={showPast ? "Aucune intervention ces deux derniers mois" : "Aucune intervention planifiée"}
                  text={showPast ? "Les interventions passées apparaissent ici." : "Planifiez un déplacement dans un secteur : ses créneaux s’ouvrent à domicile sur votre page de réservation."}
                  action={showPast ? null : <Button type="button" onClick={() => setPlan({})}>Planifier une intervention</Button>}
                />
              ) : (
                <ul className="space-y-2">
                  {occurrences.map((occurrence) => {
                    const item = interventionsById.get(occurrence.interventionId);
                    if (!item) return null;
                    const selected = selection?.type === "occurrence" && selection.interventionId === item.id && selection.dateId === occurrence.dateId;
                    return (
                      <li key={`${item.id}-${occurrence.dateId}`}>
                        <OccurrenceRow item={item} occurrence={occurrence} selected={selected} onSelect={() => { setSelection({ type: "occurrence", interventionId: item.id, dateId: occurrence.dateId }); }} />
                        {/* Téléphone et tablette : la fiche s'ouvre sous la ligne choisie. */}
                        {selected && !wide && !phoneMap && detail ? <div className="mt-2">{detail}</div> : null}
                      </li>
                    );
                  })}
                </ul>
              )}
              <button type="button" onClick={() => setShowPast((current) => !current)} className="mt-3 min-h-11 text-sm font-semibold text-animeo underline-offset-2 hover:underline">
                {showPast ? "Revenir aux interventions à venir" : "Voir les interventions passées"}
              </button>
            </section>
          ) : (
            <section aria-label="Mes secteurs">
              {data.sectors.length === 0 ? (
                <EmptyState title="Aucun secteur enregistré" text="Un secteur est un lieu et un rayon, ou les limites d’une commune, d’un département ou d’une région." action={<Button type="button" onClick={() => setSectorEdit("new")}>Nouveau secteur</Button>} />
              ) : (
                <ul className="space-y-2">
                  {data.sectors.map((sector) => (
                    <li key={sector.id}>
                      <SectorRow
                        sector={sector}
                        selected={selection?.type === "sector" && selection.id === sector.id}
                        onSelect={() => setSelection({ type: "sector", id: sector.id })}
                        onPlan={() => setPlan({ sectorId: sector.id })}
                        onEdit={() => setSectorEdit(sector)}
                        onDelete={() => deleteSector(sector)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <div className={`min-w-0 ${phoneMap ? "" : "max-lg:hidden"}`}>
          <div className="relative h-[55dvh] min-h-[320px] lg:sticky lg:top-4 lg:h-[calc(100dvh-270px)] lg:min-h-[520px]">
            {wide || phoneMap ? <SectorMap focus={focus} others={others} clients={data.clients} summaries={data.summaries} cabinet={data.cabinet} heightClassName="h-full" onBackgroundClick={() => setCardClosed(true)} onClientOpen={() => setCardClosed(true)} /> : null}
            {detail && wide && !cardClosed ? <div className="absolute bottom-3 right-3 z-[500] w-[320px]">{detail}</div> : null}
          </div>
          {/* Sous l'écran large, la fiche suit la carte au lieu de la couvrir. */}
          {detail && !wide ? <div className="mt-3">{detail}</div> : null}
          <Legend />
        </div>
      </div>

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

function OccurrenceRow({ item, occurrence, selected, onSelect }: { item: InterventionView; occurrence: OccurrenceView; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex w-full gap-3 rounded-xl border p-3 text-left transition ${selected ? "border-animeo bg-animeo-surface shadow-sm" : "border-animeo-border bg-animeo-surface hover:border-animeo-border-strong"}`}
    >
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
  );
}

function OccurrenceCard({ intervention, occurrence, clients, onEdit, menu, onClose }: { intervention: InterventionView; occurrence: OccurrenceView; clients: ZoneClient[]; onEdit: () => void; menu: ActionMenuItem[]; onClose?: () => void }) {
  const radiusNote = intervention.perimeter.kind === "RADIUS" ? `${intervention.perimeter.radiusKm} km, à vol d’oiseau` : perimeterSummary(intervention.perimeter);
  return (
    <article className="rounded-2xl border border-animeo-border bg-animeo-surface p-4 shadow-lg" data-testid="intervention-card">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-animeo-muted">{longDateLabel(occurrence.dateId, false)} · {hourLabel(intervention.start)} – {hourLabel(intervention.end)}</p>
          <h3 className="mt-0.5 text-base font-bold text-animeo-dark [overflow-wrap:anywhere]">{intervention.name}</h3>
        </div>
        {onClose ? <CloseButton onClick={onClose} label={`Fermer la fiche ${intervention.name}`} className="-mr-1.5 -mt-1.5" /> : null}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <div><dt className="text-animeo-muted">Périmètre</dt><dd className="font-semibold text-animeo-dark">{radiusNote}</dd></div>
        <div><dt className="text-animeo-muted">Réservation</dt><dd className="font-semibold text-animeo-dark">{intervention.published ? policyLabel[intervention.policy] : "Non publiée"}</dd></div>
        <div><dt className="text-animeo-muted">Clients dans la zone</dt><dd className="font-semibold tabular-nums text-animeo-dark">{clients.length}</dd></div>
        <div><dt className="text-animeo-muted">Rendez-vous</dt><dd className="font-semibold tabular-nums text-animeo-dark">{occurrence.confirmed}{occurrence.pending > 0 ? ` + ${occurrence.pending} demande${occurrence.pending > 1 ? "s" : ""}` : ""}</dd></div>
      </dl>
      <ZoneClientList clients={clients} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link href={`/dashboard/agenda?date=${occurrence.dateId}`} className="inline-flex min-h-10 items-center rounded-lg border border-animeo-border-strong px-3 text-sm font-semibold text-animeo-dark transition hover:bg-animeo-surface-alt">Voir dans l’agenda</Link>
        <Button type="button" size="sm" onClick={onEdit}>Modifier</Button>
        <ActionMenuButton label="Autres actions" items={menu} sheetTitle={intervention.name} />
      </div>
    </article>
  );
}

function SectorRow({ sector, selected, onSelect, onPlan, onEdit, onDelete }: { sector: SectorView; selected: boolean; onSelect: () => void; onPlan: () => void; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className={`rounded-xl border p-3 transition ${selected ? "border-animeo bg-animeo-surface shadow-sm" : "border-animeo-border bg-animeo-surface"}`}>
      <button type="button" onClick={onSelect} aria-pressed={selected} className="flex w-full items-start gap-3 text-left">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-animeo-soft text-animeo"><MapPin aria-hidden="true" className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-animeo-dark">{sector.name}</span>
          <span className="block text-sm text-animeo-muted">{perimeterSummary(sector.perimeter)} · {sector.clientCount} client{sector.clientCount > 1 ? "s" : ""}</span>
          <span className="block text-xs text-animeo-muted">{sector.upcomingCount > 0 ? `${sector.upcomingCount} intervention${sector.upcomingCount > 1 ? "s" : ""} à venir` : "Aucune intervention à venir"}</span>
        </span>
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-2 pl-12">
        <Button type="button" size="sm" onClick={onPlan}>Programmer ici</Button>
        <Button type="button" size="sm" variant="secondary" onClick={onEdit}>Modifier</Button>
        <IconButton variant="danger" label={`Supprimer ${sector.name}`} onClick={onDelete} className="ml-auto">
          <Trash2 aria-hidden="true" className="h-4 w-4" />
        </IconButton>
      </div>
    </div>
  );
}

function SectorCard({ sector, clients, onPlan, onEdit, onClose }: { sector: SectorView; clients: ZoneClient[]; onPlan: () => void; onEdit: () => void; onClose?: () => void }) {
  return (
    <article className="rounded-2xl border border-animeo-border bg-animeo-surface p-4 shadow-lg">
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 text-base font-bold text-animeo-dark [overflow-wrap:anywhere]">{sector.name}</h3>
        {onClose ? <CloseButton onClick={onClose} label={`Fermer la fiche ${sector.name}`} className="-mr-1.5 -mt-1.5" /> : null}
      </div>
      <p className="mt-0.5 text-sm text-animeo-muted">{perimeterSummary(sector.perimeter)}{sector.perimeter.kind === "RADIUS" ? `, autour de ${sector.perimeter.label}` : ""}</p>
      <p className="mt-2 text-sm text-animeo-dark"><strong className="tabular-nums">{clients.length}</strong> client{clients.length > 1 ? "s" : ""} dans la zone</p>
      <ZoneClientList clients={clients} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={onPlan}>Programmer ici</Button>
        <Button type="button" size="sm" variant="secondary" onClick={onEdit}>Modifier</Button>
      </div>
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

function Legend() {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-animeo-muted" aria-label="Légende de la carte">
      <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-animeo-brand" />Clients dans le secteur, à la couleur de leur animal</li>
      <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-animeo-brand opacity-35" />Clients hors du secteur, atténués</li>
      <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-4 rounded-sm border border-dashed border-animeo-muted" />Autres secteurs</li>
    </ul>
  );
}
