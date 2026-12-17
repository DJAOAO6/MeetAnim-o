"use client";

import { useEffect, useMemo, useState } from "react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { DashboardCard } from "@/components/dashboard/dashboard-card";
import { PeriodSelect, type DashboardPeriod } from "@/components/dashboard/dashboard-period";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { useAvailabilityState } from "@/components/availability/availability-state-provider";
import { daySlotsFor } from "@/lib/availability-status";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";
import { dateId, referenceDate, startOfWeek, weekDatesFrom } from "@/components/dashboard/dashboard-date";

const weekdayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const fullDayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const monthFormatter = new Intl.DateTimeFormat("fr-FR", { month: "short" });

function capitalize(value: string) {
  return value.charAt(0).toLocaleUpperCase("fr-FR") + value.slice(1).replace(".", "");
}

const monthLongFormatter = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const dayMonthFormatter = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });

type Column = { id: string; label: string; shortLabel?: string; fullLabel: string; count: number; closed: boolean; when: "past" | "today" | "future" };

/**
 * Nombre de rendez-vous sur la période, toujours en colonnes (remarque de
 * Loïc, 2026-12-17 : la semaine en colonnes et le mois ou l'année en courbe,
 * « ce n'est pas le même graphique »). Une colonne par jour sur la semaine,
 * par semaine sur le mois, par mois sur l'année ; la période en cours est
 * encadrée, ce qui est passé est foncé, ce qui vient est clair.
 *
 * referenceDate() lit l'horloge de la machine qui exécute le code : le rendu
 * serveur et la première passe client peuvent calculer des semaines
 * différentes près de minuit ou entre deux fuseaux, ce qui provoque un vrai
 * écart d'hydratation (AUDIT_COMPLET.md P2-18). useHasMounted garantit que
 * les deux affichent d'abord le même graphique vide.
 */
export function DashboardActivityChart() {
  const { appointments, ensureRange } = useAppointments();
  const mounted = useHasMounted();
  const [period, setPeriod] = useState<DashboardPeriod>("week");
  // La vue « année » couvre janvier à décembre, au-delà de la fenêtre
  // chargée d'office : on la demande quand elle est choisie.
  useEffect(() => {
    if (period === "year") {
      const year = new Date().getFullYear();
      void ensureRange(`${year}-01-01`, `${year}-12-31`);
    }
  }, [ensureRange, period]);

  const { availability, practiceMode } = useAvailabilityState();

  const chart = useMemo(() => {
    if (!mounted) return null;
    const active = appointments.filter((appointment) => appointment.status !== "cancelled");
    const countBetween = (from: string, to: string) => active.filter((appointment) => appointment.date >= from && appointment.date <= to).length;
    const today = referenceDate();
    const todayId = dateId(today);
    const whenOf = (from: string, to: string): Column["when"] => (to < todayId ? "past" : from > todayId ? "future" : "today");
    let columns: Column[];

    if (period === "week") {
      columns = weekDatesFrom(startOfWeek(today)).map((date) => {
        const id = dateId(date);
        const count = countBetween(id, id);
        const open = (hasCabinet(practiceMode) && daySlotsFor(availability, "cabinet", date).length > 0)
          || (visitsHomes(practiceMode) && daySlotsFor(availability, "home", date).length > 0);
        // Un jour sans horaires ni rendez-vous est « Fermé » ; avec un rendez-vous, il compte.
        return { id, label: capitalize(weekdayFormatter.format(date)), fullLabel: fullDayFormatter.format(date), count, closed: !open && count === 0, when: whenOf(id, id) };
      });
    } else if (period === "month") {
      // Semaines calendaires du mois courant, bornées au mois : la dernière
      // semaine peut n'en compter que deux jours, et c'est juste ainsi.
      const first = new Date(today.getFullYear(), today.getMonth(), 1);
      const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      columns = [];
      let cursor = startOfWeek(first);
      while (cursor <= last) {
        const days = weekDatesFrom(cursor).map(dateId).filter((id) => id >= dateId(first) && id <= dateId(last));
        if (days.length > 0) {
          const from = days[0];
          const to = days[days.length - 1];
          const range = `du ${dayMonthFormatter.format(new Date(`${from}T12:00:00`))} au ${dayMonthFormatter.format(new Date(`${to}T12:00:00`))}`;
          columns.push({ id: from, label: `S${columns.length + 1}`, fullLabel: `Semaine ${columns.length + 1}, ${range}`, count: countBetween(from, to), closed: false, when: whenOf(from, to) });
        }
        cursor = new Date(cursor.getTime() + 7 * 24 * 60 * 60 * 1000);
      }
    } else {
      columns = Array.from({ length: 12 }, (_, month) => {
        const start = new Date(today.getFullYear(), month, 1);
        const from = dateId(start);
        const to = dateId(new Date(today.getFullYear(), month + 1, 0));
        const label = capitalize(monthFormatter.format(start));
        return { id: from, label, shortLabel: label.charAt(0), fullLabel: monthLongFormatter.format(start), count: countBetween(from, to), closed: false, when: whenOf(from, to) };
      });
    }
    return { columns, total: columns.reduce((sum, column) => sum + column.count, 0), max: Math.max(1, ...columns.map((column) => column.count)) };
  }, [mounted, appointments, availability, practiceMode, period]);

  const periodWords = period === "week" ? "cette semaine" : period === "month" ? "ce mois-ci" : "cette année";
  const stepWords = period === "week" ? "" : period === "month" ? " · par semaine" : " · par mois";

  return (
    <DashboardCard
      icon="chartLine"
      title="Rendez-vous"
      subtitle={chart ? `${chart.total} ${periodWords}${stepWords}` : capitalize(periodWords)}
      action={<PeriodSelect value={period} onChange={setPeriod} label="Période du graphique" />}
    >
      {chart ? (
        <Columns
          columns={chart.columns}
          max={chart.max}
          ariaLabel={period === "week" ? "Rendez-vous par jour, cette semaine" : period === "month" ? "Rendez-vous par semaine, ce mois-ci" : "Rendez-vous par mois, cette année"}
          currentLabel={period === "week" ? "Passés et aujourd’hui" : "Passés et en cours"}
          currentMark={period === "week" ? "auj." : null}
        />
      ) : <div className="h-[196px] max-sm:h-[146px]" />}
    </DashboardCard>
  );
}

/**
 * Colonnes (maquette validée le 2026-12-08) : hauteur = nombre de
 * rendez-vous rapporté à la colonne la plus chargée, pas de barre pour zéro.
 * Orange foncé pour le passé et la période en cours, clair pour la suite ;
 * la période en cours encadrée, les jours fermés grisés avec « Fermé ».
 */
function Columns({ columns, max, ariaLabel, currentLabel, currentMark }: { columns: Column[]; max: number; ariaLabel: string; currentLabel: string; currentMark: string | null }) {
  const dense = columns.length > 7;
  return (
    <div>
      <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-animeo-muted" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-animeo" />{currentLabel}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-animeo/35" />À venir</span>
      </p>
      <ol aria-label={ariaLabel} className={`grid px-1 sm:px-3 ${dense ? "gap-1 sm:gap-2" : "gap-1.5 sm:gap-3.5"}`} style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
        {columns.map((column) => (
          <li
            key={column.id}
            data-testid="week-column"
            data-when={column.when}
            data-closed={column.closed || undefined}
            className={column.when === "today" ? "rounded-md outline-[1.5px] outline-offset-4 outline-animeo outline-solid" : ""}
          >
            <span className="sr-only">
              {column.fullLabel}{column.when === "today" ? " (en cours)" : ""} : {column.closed ? "fermé" : `${column.count} rendez-vous`}
            </span>
            <div aria-hidden="true" className="flex h-[170px] flex-col items-center justify-end border-b-[1.5px] border-animeo-border max-sm:h-[120px]">
              {column.closed ? (
                <span className="pb-1 text-xs text-animeo-muted">Fermé</span>
              ) : (
                <>
                  <span data-testid="week-count" className="mb-1 text-[13px] font-semibold tabular-nums text-animeo-dark">{column.count}</span>
                  {column.count > 0 ? (
                    <span
                      data-testid="week-bar"
                      className={`block rounded-t-md ${dense ? "w-[76%] sm:w-[64%]" : "w-[70%] sm:w-[56%]"} ${column.when === "future" ? "bg-animeo/35" : "bg-animeo"}`}
                      style={{ height: `calc(${column.count / max} * (100% - 1.5rem))` }}
                    />
                  ) : null}
                </>
              )}
            </div>
            <span aria-hidden="true" className={`mt-1.5 block truncate text-center text-xs ${column.closed ? "text-animeo-muted" : "text-animeo-text"}`}>
              {column.shortLabel ? <><span className="sm:hidden">{column.shortLabel}</span><span className="max-sm:hidden">{column.label}</span></> : column.label}
              {column.when === "today" && currentMark ? <span className="font-semibold text-animeo max-sm:hidden"> · {currentMark}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
