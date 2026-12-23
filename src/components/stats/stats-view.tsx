"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ChartColumn, ChevronDown, ChevronLeft, ChevronRight, PawPrint, Send, Users } from "lucide-react";
import { HandheldPageBar } from "@/components/layout/handheld-page-bar";
import { buttonBaseClassName, buttonSizeClassName, buttonVariantClassName } from "@/components/ui/button-styles";
import { DateInput } from "@/components/ui/date-time-input";
import { FiltersButton } from "@/components/ui/filters-popover";
import { SpeciesGlyph } from "@/components/ui/species-avatar";
import { TabPanel, Tabs } from "@/components/ui/tabs";
import {
  Bar,
  BarRow,
  busiestDays,
  chartColors,
  EmptyState,
  formatEuros,
  formatNumber,
  KeyFigures,
  Legend,
  LegendKey,
  MonthColumns,
  ScheduleGrid,
  StatBlock,
  useColumnDetail,
  type ChartColumn as Column,
} from "@/components/stats/stats-ui";
import { formatDuration } from "@/lib/agenda-selection";
import { notify } from "@/lib/notify";
import { getStatsAction } from "@/lib/stats-actions";
import { delayWords, monthName, niceMax, periodLabel, periodWords, resolveRange, shiftAnchor, SHORT_MONTHS } from "@/lib/stats-periods";
import { periodOptions, speciesOptions, type StatsData, type StatsFilters, type StatsMonth, type StatsPeriod, type StatsPlace, type StatsSpecies } from "@/data/stats";

type StatsTab = "activity" | "clients" | "animals";

const tabs = [
  { id: "activity" as const, label: "Activité", icon: <ChartColumn aria-hidden="true" className="h-4 w-4" /> },
  { id: "clients" as const, label: "Clients", icon: <Users aria-hidden="true" className="h-4 w-4" /> },
  { id: "animals" as const, label: "Animaux", icon: <PawPrint aria-hidden="true" className="h-4 w-4" /> },
];

const TOUCH_HINT = "Touchez ou survolez un mois pour voir son détail";
const plural = (count: number, word: string) => `${formatNumber(count)} ${word}${count > 1 ? "s" : ""}`;
const animalCount = (count: number) => `${formatNumber(count)} ${count > 1 ? "animaux" : "animal"}`;
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const fieldClassName = "h-11 rounded-lg bg-animeo-surface px-3 text-sm font-semibold text-animeo-dark outline-none transition focus:ring-2 focus:ring-animeo max-md:text-base";
const UNIT_NAMES: Record<StatsPeriod, [string, string]> = {
  month: ["Mois précédent", "Mois suivant"],
  quarter: ["Trimestre précédent", "Trimestre suivant"],
  year: ["Année précédente", "Année suivante"],
  custom: ["", ""],
};

type StatsViewProps = {
  initialStats: StatsData;
  initialFilters: StatsFilters;
  serviceOptions: Array<{ id: string; name: string }>;
};

export function StatsView({ initialStats, initialFilters, serviceOptions }: StatsViewProps) {
  const [filters, setFilters] = useState(initialFilters);
  // Les chiffres gardent les filtres qui les ont produits : pendant un calcul,
  // une phrase ne parle jamais d'une autre période que celle qu'on lit.
  const [shown, setShown] = useState({ stats: initialStats, filters: initialFilters });
  const [tab, setTab] = useState<StatsTab>("activity");
  const [isPending, startTransition] = useTransition();
  const currentMonth = initialFilters.anchor;
  const now = new Date(`${currentMonth}-01T00:00:00Z`);

  function applyFilters(next: StatsFilters) {
    setFilters(next);
    if (next.period === "custom" && (!validDate(next.startDate) || !validDate(next.endDate))) return;
    startTransition(async () => {
      // Sans réseau, l'écran reste sur les chiffres d'avant, avec leurs filtres.
      const result = await getStatsAction(next).catch(() => undefined);
      if (result === undefined) {
        setFilters(shown.filters);
        notify.error("Connexion impossible. Les chiffres affichés n’ont pas changé : réessayez dans un instant.");
      } else if (result) setShown({ stats: result, filters: next });
    });
  }

  /** « Dates au choix » part de ce qu'on regardait, plutôt que de deux champs vides. */
  function changePeriod(period: StatsPeriod) {
    if (period !== "custom" || filters.period === "custom") return applyFilters({ ...filters, period });
    const { from, to } = resolveRange(filters, now);
    const day = (time: number) => new Date(time).toISOString().slice(0, 10);
    applyFilters({ ...filters, period, startDate: day(from.getTime()), endDate: day(to.getTime() - 86_400_000) });
  }

  const waitingForDates = filters.period === "custom" && (!validDate(filters.startDate) || !validDate(filters.endDate));
  const label = waitingForDates ? "Choisissez deux dates" : periodLabel(filters, now);
  const earlier = shiftAnchor(filters, -1, currentMonth);
  const later = shiftAnchor(filters, 1, currentMonth);
  const activeFilters = [filters.serviceId, filters.species, filters.place].filter((value) => value !== "all").length;
  const panel = { stats: shown.stats, filters: shown.filters, words: periodWords(shown.filters, now) };

  return (
    <>
      <HandheldPageBar className="pl-4">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight text-animeo-dark">Statistiques</h1>
          <p className="truncate text-[13px] leading-tight text-animeo-muted" aria-live="polite">{isPending ? "Calcul en cours…" : plural(shown.stats.overview.consultations, "consultation")}</p>
        </div>
      </HandheldPageBar>

      <div className="mb-4 flex flex-wrap items-center gap-2 handheld:mt-1.5">
        <h1 className="mr-auto text-2xl font-semibold leading-tight tracking-tight text-animeo-dark handheld:hidden">Statistiques</h1>
        {filters.period === "custom" ? (
          <div className="flex items-center gap-2 max-sm:w-full max-sm:flex-col max-sm:items-stretch">
            <DateField label="Du" value={filters.startDate} onChange={(startDate) => applyFilters({ ...filters, startDate })} />
            <DateField label="Au" value={filters.endDate} onChange={(endDate) => applyFilters({ ...filters, endDate })} />
          </div>
        ) : (
          <div role="group" aria-label="Dates affichées" className="flex items-center justify-between rounded-lg bg-animeo-surface max-sm:w-full">
            <PeriodArrow label={UNIT_NAMES[filters.period][0]} direction="earlier" target={earlier} onGo={(anchor) => applyFilters({ ...filters, anchor })} />
            <strong className="min-w-[9.5rem] text-center text-sm font-semibold text-animeo-dark" aria-live="polite">{label}</strong>
            <PeriodArrow label={UNIT_NAMES[filters.period][1]} direction="later" target={later} onGo={(anchor) => applyFilters({ ...filters, anchor })} />
          </div>
        )}
        <label className="relative max-sm:flex-1">
          <span className="sr-only">Période</span>
          <select value={filters.period} onChange={(event) => changePeriod(event.target.value as StatsPeriod)} className={`${fieldClassName} w-full appearance-none pr-9`}>
            {periodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-animeo-muted" />
        </label>
        <FiltersButton title="Filtres" activeCount={activeFilters} onReset={() => applyFilters({ ...filters, serviceId: "all", species: "all", place: "all" })}>
          <FilterSelect label="Prestation" value={filters.serviceId} options={[{ value: "all", label: "Toutes les prestations" }, ...serviceOptions.map((option) => ({ value: option.id, label: option.name }))]} onChange={(serviceId) => applyFilters({ ...filters, serviceId })} />
          <FilterSelect label="Espèce" value={filters.species} options={speciesOptions} onChange={(species) => applyFilters({ ...filters, species: species as StatsSpecies })} />
          <FilterSelect label="Lieu" value={filters.place} options={[{ value: "all", label: "Domicile et cabinet" }, { value: "DOMICILE", label: "Domicile" }, { value: "CABINET", label: "Cabinet" }]} onChange={(place) => applyFilters({ ...filters, place: place as StatsPlace })} />
        </FiltersButton>
      </div>

      <div className="mb-4 w-full rounded-[10px] bg-animeo-surface p-1 sm:w-fit">
        <Tabs label="Statistiques" idPrefix="stats" variant="soft" stretch tabs={tabs} value={tab} onChange={setTab} />
      </div>

      <TabPanel idPrefix="stats" tab={tab} className={`space-y-4 pb-6 transition-opacity md:space-y-5 ${isPending ? "opacity-60" : ""}`}>
        {tab === "activity" ? <ActivityPanel {...panel} /> : tab === "clients" ? <ClientsPanel {...panel} /> : <AnimalsPanel {...panel} />}
      </TabPanel>
    </>
  );
}

function PeriodArrow({ label, direction, target, onGo }: { label: string; direction: "earlier" | "later"; target: string | null; onGo: (anchor: string) => void }) {
  const Icon = direction === "earlier" ? ChevronLeft : ChevronRight;
  return (
    <button type="button" disabled={!target} onClick={() => target && onGo(target)} aria-label={label} className="flex h-11 w-11 items-center justify-center rounded-lg text-animeo-dark transition enabled:hover:bg-animeo-soft disabled:cursor-not-allowed disabled:opacity-35">
      <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
    </button>
  );
}

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-animeo-muted">
      <span className="shrink-0 max-sm:w-6">{label}</span>
      <DateInput value={value} onChange={(event) => onChange(event.target.value)} className={`${fieldClassName} max-sm:flex-1 sm:w-44`} />
    </label>
  );
}

function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: Array<{ value: string; label: string }>; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-animeo-muted">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="h-11 w-full rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-sm font-medium text-animeo-dark outline-none transition focus:border-animeo max-md:text-base">
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

type PanelProps = { stats: StatsData; filters: StatsFilters; words: string };

const columnBase = (month: StatsMonth) => {
  const label = SHORT_MONTHS[Number(month.id.slice(5)) - 1];
  // « juin » et « juil » : trois lettres ne les distingueraient pas.
  return { id: month.id, label, shortLabel: label.startsWith("jui") ? label.slice(0, 4) : label.slice(0, 3), current: month.shown };
};

function EvolutionBlock({ months }: { months: StatsMonth[] }) {
  const [measure, setMeasure] = useState<"revenue" | "consultations">("revenue");
  const [detail, setDetail] = useColumnDetail();
  const money = measure === "revenue";
  const valuesOf = (month: StatsMonth) => money ? { done: month.revenue, coming: month.upcomingRevenue } : { done: month.consultations, coming: month.upcoming };
  const format = money ? formatEuros : formatNumber;
  const totals = months.map((month) => valuesOf(month).done + valuesOf(month).coming);
  const best = Math.max(...totals);
  const columns = months.map((month, index): Column => {
    const { done, coming } = valuesOf(month);
    const amount = money ? formatEuros(done) : plural(done, "consultation");
    // Un chiffre sur le meilleur mois et sur le mois affiché, pas sur les douze.
    const alone = month.shown && months.filter((item) => item.shown).length === 1;
    return {
      ...columnBase(month),
      detail: `${monthName(month.id)} : ${amount}${coming > 0 ? `, et ${format(coming)} à venir` : ""}`,
      parts: [{ value: done, tone: month.shown ? "full" : "light" }, { value: coming, tone: "coming" }],
      top: totals[index] > 0 && (alone || index === totals.indexOf(best)) ? `${coming > 0 ? "≈ " : ""}${format(totals[index])}` : undefined,
    };
  });
  return (
    <StatBlock
      title="Évolution sur 12 mois"
      description={<span aria-live="polite">{detail ?? TOUCH_HINT}</span>}
      action={
        <div role="group" aria-label="Chiffre du graphique" className="flex rounded-lg bg-animeo-soft p-[3px]">
          {([["revenue", "Chiffre d’affaires"], ["consultations", "Consultations"]] as const).map(([id, text]) => (
            <button key={id} type="button" aria-pressed={measure === id} onClick={() => { setMeasure(id); setDetail(null); }} className={`min-h-[38px] rounded-md px-3 text-[13px] font-semibold transition handheld:min-h-11 ${measure === id ? "bg-animeo-surface text-animeo-dark" : "text-animeo-muted hover:text-animeo-dark"}`}>{text}</button>
          ))}
        </div>
      }
    >
      {best > 0 ? (
        <>
          <MonthColumns label={money ? "Chiffre d’affaires mois par mois" : "Consultations mois par mois"} columns={columns} max={niceMax(best)} formatTick={format} onDetail={setDetail} />
          <Legend>
            <LegendKey color={chartColors.full}>{months.filter((month) => month.shown).length > 1 ? "Période affichée" : "Mois affiché"}</LegendKey>
            {months.some((month) => !month.shown) ? <LegendKey color={chartColors.light}>Autres mois</LegendKey> : null}
            {months.some((month) => month.upcoming > 0) ? <LegendKey coming>Rendez-vous à venir</LegendKey> : null}
          </Legend>
        </>
      ) : <EmptyState>Votre activité s’affichera ici, mois par mois, dès la première consultation.</EmptyState>}
    </StatBlock>
  );
}

function ActivityPanel({ stats, filters, words }: PanelProps) {
  const { overview, appointments, services, places, zones, schedule } = stats;
  const booked = appointments.done + appointments.upcoming + appointments.cancelled;
  const blocks = [
    { label: appointments.done > 1 ? "réalisés" : "réalisé", value: appointments.done, color: chartColors.full, coming: false },
    { label: "à venir", value: appointments.upcoming, color: undefined, coming: true },
    { label: appointments.cancelled > 1 ? "annulés" : "annulé", value: appointments.cancelled, color: "var(--theme-border-strong)", coming: false },
  ];
  const expected = formatEuros(overview.revenue + appointments.upcomingRevenue);
  const topService = services[0]?.revenue || 1;
  const topZone = zones[0]?.revenue || 1;
  const hourly = (item: { revenue: number; minutes: number }) => item.minutes > 0 ? formatEuros((item.revenue / item.minutes) * 60) : "–";
  const length = (item: { consultations: number; minutes: number }) => formatDuration(Math.round(item.minutes / item.consultations / 5) * 5);

  return (
    <>
      <KeyFigures items={[
        { label: "Chiffre d’affaires", value: formatEuros(overview.revenue), detail: overview.variationPct == null ? "pas encore de période à comparer" : overview.variationPct > 100 ? `contre ${formatEuros(overview.previousRevenue)} avant` : `${overview.variationPct > 0 ? "+" : overview.variationPct < 0 ? "−" : ""}${Math.abs(overview.variationPct)}\u00a0% ${overview.comparedTo}` },
        { label: "Consultations", value: formatNumber(overview.consultations), detail: appointments.upcoming > 0 ? `${formatNumber(appointments.upcoming)} encore ${appointments.upcoming > 1 ? "prévues" : "prévue"}` : words },
        { label: "Prix moyen", value: overview.averagePrice == null ? "–" : formatEuros(overview.averagePrice), detail: "par consultation" },
        { label: "Temps en consultation", value: overview.minutes > 0 ? formatDuration(overview.minutes) : "–", detail: "hors trajets" },
      ]} />

      <EvolutionBlock months={stats.months} />

      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-2">
        <StatBlock title={filters.period === "month" ? "Rendez-vous du mois" : "Rendez-vous"} description={booked > 0 ? `${formatNumber(booked)} rendez-vous pris ${words}` : undefined}>
          {booked > 0 ? (
            <>
              <div aria-hidden="true" className="flex h-7 gap-0.5">
                {blocks.map((block) => block.value > 0 ? <div key={block.label} className={`min-w-1 rounded ${block.coming ? "border-[1.5px] border-dashed border-animeo" : ""}`} style={{ flex: `${block.value} 1 0`, backgroundColor: block.color }} /> : null)}
              </div>
              <dl className="mt-3.5 grid grid-cols-3 gap-3">
                {blocks.map((block) => (
                  <div key={block.label} className="flex flex-col-reverse justify-end">
                    <dt className="mt-0.5 text-[13px] text-animeo-muted"><LegendKey color={block.color} coming={block.coming}>{block.label}</LegendKey></dt>
                    <dd className="text-[22px] font-semibold leading-tight tabular-nums text-animeo-dark">{formatNumber(block.value)}</dd>
                  </div>
                ))}
              </dl>
              {appointments.upcoming > 0 ? (
                <p className="mt-4 border-t border-animeo-border pt-3.5 text-sm leading-normal text-animeo-text">
                  {filters.period === "month" ? <>Avec les rendez-vous à venir, le mois devrait finir autour de <strong className="font-semibold text-animeo-dark">{expected}</strong>.</> : <>Avec les rendez-vous déjà pris, la période atteint <strong className="font-semibold text-animeo-dark">{expected}</strong>.</>}
                </p>
              ) : null}
            </>
          ) : <EmptyState>Aucun rendez-vous {words}.</EmptyState>}
        </StatBlock>

        <StatBlock title="Vos jours et heures" description={busiestDays(schedule) ?? "Vos consultations, selon l’heure de début"}>
          {overview.consultations > 0 ? <ScheduleGrid {...schedule} /> : <EmptyState>Aucune consultation {words}.</EmptyState>}
        </StatBlock>
      </div>

      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <StatBlock title="Prestations" description="Ce que chacune rapporte, et le temps qu’elle prend">
          {services.length === 0 ? <EmptyState>Aucune consultation {words}.</EmptyState> : (
            <>
              <div className="space-y-4 md:hidden">
                {services.map((item) => <BarRow key={item.label} label={item.label} value={formatEuros(item.revenue)} detail={`${plural(item.consultations, "séance")} · ${length(item)} · ${hourly(item)} de l’heure`} share={item.revenue / topService} />)}
              </div>
              <table className="w-full text-sm text-animeo-dark max-md:hidden">
                <thead>
                  <tr className="text-right text-[12.5px] text-animeo-muted [&>th]:pb-2.5 [&>th]:font-medium">
                    <th scope="col" className="w-2/5 text-left">Prestation</th><th scope="col">Séances</th><th scope="col">Durée</th><th scope="col">De l’heure</th><th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {services.map((item) => (
                    <tr key={item.label} className="border-t border-animeo-border text-right tabular-nums [&>td]:whitespace-nowrap [&>td]:py-2.5 [&>td]:pl-3">
                      <th scope="row" className="py-2.5 text-left font-medium [overflow-wrap:anywhere]">{item.label}<Bar share={item.revenue / topService} className="mt-1.5 h-1.5!" /></th>
                      <td>{formatNumber(item.consultations)}</td><td>{length(item)}</td><td>{hourly(item)}</td><td className="font-semibold">{formatEuros(item.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </StatBlock>

        <StatBlock title={places.length === 1 ? (places[0].mode === "DOMICILE" ? "À domicile" : "Au cabinet") : "Domicile et cabinet"}>
          {overview.consultations === 0 ? <EmptyState>Aucune consultation {words}.</EmptyState> : (
            <>
              {places.length > 1 ? (
                <div aria-hidden="true" className="mb-3 flex h-3 gap-0.5">
                  {places.map((item) => item.revenue > 0 ? <div key={item.mode} className="min-w-1 rounded" style={{ flex: `${item.revenue} 1 0`, backgroundColor: item.mode === "DOMICILE" ? chartColors.home : chartColors.full }} /> : null)}
                </div>
              ) : null}
              <dl className="grid grid-cols-2 gap-3">
                {places.map((item) => (
                  <div key={item.mode} className="min-w-0">
                    <dt className="text-[13px] text-animeo-muted"><LegendKey color={item.mode === "DOMICILE" ? chartColors.home : chartColors.full}>{item.mode === "DOMICILE" ? "Domicile" : "Cabinet"}</LegendKey></dt>
                    <dd className="mt-0.5 text-xl font-semibold leading-tight tabular-nums text-animeo-dark">{formatEuros(item.revenue)}</dd>
                    <dd className="mt-0.5 text-[12.5px] leading-snug text-animeo-muted">{plural(item.consultations, "séance")}{item.consultations > 0 ? ` · ${formatEuros(item.revenue / item.consultations)} en moyenne` : ""}</dd>
                  </div>
                ))}
              </dl>
              {zones.length > 0 ? (
                <div className="mt-5 border-t border-animeo-border pt-4">
                  <h3 className="mb-3 text-sm font-semibold text-animeo-dark">À domicile, par secteur</h3>
                  <div className="space-y-3">
                    {zones.map((zone) => <BarRow key={zone.label} label={`${zone.label} · ${plural(zone.consultations, "séance")}`} value={formatEuros(zone.revenue)} share={zone.revenue / topZone} color={chartColors.home} />)}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </StatBlock>
      </div>
      <Source />
    </>
  );
}

function ClientsPanel({ stats, words }: PanelProps) {
  const { clients, reminders, overdue, months } = stats;
  const [detail, setDetail] = useColumnDetail();
  const best = Math.max(...months.map((month) => month.newClients + month.knownClients));
  const columns = months.map((month): Column => ({
    ...columnBase(month),
    detail: `${monthName(month.id)} : ${month.newClients} ${month.newClients > 1 ? "nouveaux clients" : "nouveau client"}, ${month.knownClients} déjà ${month.knownClients > 1 ? "venus" : "venu"}`,
    parts: [{ value: month.knownClients, tone: "light" }, { value: month.newClients, tone: "full" }],
    top: month.newClients > 0 ? String(month.newClients) : undefined,
  }));
  const topCity = clients.cities.reduce((most, city) => Math.max(most, city.value), 1);
  return (
    <>
      <KeyFigures items={[
        { label: "Clients vus", value: formatNumber(clients.seen), detail: words },
        { label: "Nouveaux clients", value: formatNumber(clients.new), detail: `${formatNumber(clients.previousNew)} sur la période d’avant` },
        { label: "Reviennent après", value: clients.returnDays == null ? "–" : delayWords(clients.returnDays), detail: clients.returnDays == null ? "aucun client revu pour l’instant" : "en moyenne" },
        ...(reminders ? [{ label: "Relances", value: reminders.sent > 0 ? `${reminders.bookedAgain} sur ${reminders.sent}` : "0", detail: reminders.sent === 0 ? `envoyée ${words}` : reminders.bookedAgain > 1 ? "ont donné un rendez-vous" : "a donné un rendez-vous" }] : []),
      ]} />

      <StatBlock title="Nouveaux clients et fidèles" description={<span aria-live="polite">{detail ?? "Clients vus chaque mois. Le chiffre indique les nouveaux."}</span>}>
        {best > 0 ? (
          <>
            <MonthColumns label="Clients vus mois par mois" columns={columns} max={niceMax(best)} formatTick={formatNumber} onDetail={setDetail} />
            <Legend><LegendKey color={chartColors.full}>Nouveaux clients</LegendKey><LegendKey color={chartColors.light}>Déjà venus</LegendKey></Legend>
          </>
        ) : <EmptyState>Vos clients s’afficheront ici, mois par mois, dès la première consultation.</EmptyState>}
      </StatBlock>

      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-2">
        <StatBlock title="À revoir" description={overdue.total > 0 ? `${animalCount(overdue.total)} ${overdue.total > 1 ? "n’ont pas été vus" : "n’a pas été vu"} depuis plus d’un an` : undefined}>
          {overdue.total === 0 ? <EmptyState>Aucun animal à revoir : tous ont été vus dans l’année ou ont un rendez-vous prévu.</EmptyState> : (
            <>
              <ul>
                {overdue.animals.map((animal) => (
                  <li key={animal.id} className="border-t border-animeo-border">
                    <Link href={`/dashboard/clients/${animal.clientId}?animal=${animal.id}`} className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-animeo-soft">
                      <SpeciesGlyph species={animal.species} className="h-6.5 w-6.5 text-animeo-muted" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-animeo-dark">{animal.name}</span>
                        <span className="block truncate text-[13px] text-animeo-muted">{animal.clientName}</span>
                      </span>
                      <span className="shrink-0 text-[13px] text-animeo-muted">il y a {animal.months} mois</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {reminders ? (
                <Link href="/dashboard/rappels" className={`mt-3 ${buttonBaseClassName} ${buttonSizeClassName.md} ${buttonVariantClassName.secondary}`}><Send aria-hidden="true" className="h-4 w-4" />Voir les relances</Link>
              ) : null}
            </>
          )}
        </StatBlock>

        <StatBlock title="Où habitent vos clients" description={clients.cities.length > 0 ? `Clients vus ${words}` : undefined}>
          {clients.cities.length === 0 ? <EmptyState>Aucun client vu {words}.</EmptyState> : (
            <div className="space-y-3.5">{clients.cities.map((city) => <BarRow key={city.label} label={city.label} value={plural(city.value, "client")} share={city.value / topCity} color={city.rest ? chartColors.light : undefined} />)}</div>
          )}
        </StatBlock>
      </div>
    </>
  );
}

function AnimalsPanel({ stats, words }: PanelProps) {
  const { seen, species, ages, rhythm } = stats.animals;
  const [chosen, setChosen] = useState<string | null>(null);
  // L'espèce choisie peut manquer sur une autre période : la première prend sa place.
  const selected = species.find((item) => item.label === chosen) ?? species[0];
  const topAge = ages.reduce((most, age) => Math.max(most, age.value), 1);
  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-2">
        <StatBlock title="Espèces" description={seen > 0 ? `${animalCount(seen)} ${seen > 1 ? "vus" : "vu"} ${words}. Choisissez une espèce pour voir ses races.` : undefined}>
          {!selected ? <EmptyState>Aucun animal vu {words}.</EmptyState> : (
            <div className="-mx-3 -mt-1.5">
              {species.map((item) => (
                <button key={item.label} type="button" aria-pressed={item === selected} onClick={() => setChosen(item.label)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition ${item === selected ? "bg-animeo-bg" : "hover:bg-animeo-surface-alt"}`}>
                  <SpeciesGlyph species={item.label} className="h-7.5 w-7.5 text-animeo-dark" />
                  <span className="min-w-0 flex-1"><BarRow label={item.label} value={animalCount(item.value)} share={item.value / Math.max(...species.map((other) => other.value))} /></span>
                </button>
              ))}
            </div>
          )}
        </StatBlock>

        <StatBlock title={selected ? `Races : ${selected.label === "NAC" ? "NAC" : selected.label.toLowerCase()}` : "Races"} description={selected ? "Les plus vues" : undefined}>
          {!selected ? <EmptyState>Aucun animal vu {words}.</EmptyState> : (
            <div className="space-y-3.5">{selected.breeds.map((breed) => <BarRow key={breed.label} label={breed.label} value={formatNumber(breed.value)} share={breed.value / Math.max(...selected.breeds.map((item) => item.value))} color={breed.rest ? chartColors.light : undefined} />)}</div>
          )}
        </StatBlock>
      </div>

      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-2">
        <StatBlock title="Âge des animaux">
          {ages.length === 0 ? <EmptyState>Aucun animal vu {words}.</EmptyState> : (
            <div className="space-y-3.5">{ages.map((age) => <BarRow key={age.label} label={age.label} value={animalCount(age.value)} share={age.value / topAge} />)}</div>
          )}
        </StatBlock>
        <StatBlock title="Rythme de suivi" description="Temps moyen entre deux séances, depuis vos débuts">
          {rhythm.length === 0 ? <EmptyState>Il s’affichera quand un animal sera revenu une deuxième fois.</EmptyState> : (
            <dl className="divide-y divide-animeo-border">
              {rhythm.map((item) => (
                <div key={item.species} className="flex items-center gap-3 py-2.5 text-sm text-animeo-dark first:pt-0 last:pb-0">
                  <SpeciesGlyph species={item.species} className="h-6 w-6" />
                  <dt className="flex-1">{item.species}</dt>
                  <dd className="font-semibold">{delayWords(item.days)}</dd>
                </div>
              ))}
            </dl>
          )}
        </StatBlock>
      </div>
    </>
  );
}

function Source() {
  return <p className="text-center text-xs leading-5 text-animeo-muted">Montants d’après le prix des rendez-vous réalisés dans l’agenda. Ce n’est pas votre comptabilité.</p>;
}
