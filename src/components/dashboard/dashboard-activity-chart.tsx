"use client";

import { useEffect, useMemo, useState } from "react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { DashboardCard } from "@/components/dashboard/dashboard-card";
import { PeriodSelect, type DashboardPeriod } from "@/components/dashboard/dashboard-period";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { useAvailabilityState } from "@/components/availability/availability-state-provider";
import { daySlotsFor } from "@/lib/availability-status";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";
import { RevenueChart } from "@/components/stats/stats-ui";
import { dateId, referenceDate, startOfWeek, weekDatesFrom } from "@/components/dashboard/dashboard-date";

const weekdayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const fullDayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const monthFormatter = new Intl.DateTimeFormat("fr-FR", { month: "short" });

function capitalize(value: string) {
  return value.charAt(0).toLocaleUpperCase("fr-FR") + value.slice(1).replace(".", "");
}

const subtitles: Record<Exclude<DashboardPeriod, "week">, string> = {
  month: "Un point par semaine",
  year: "Un point par mois",
};

/**
 * Nombre de rendez-vous sur la période, en courbe.
 *
 * Le pas de la courbe suit la période choisie : trente points quotidiens sur
 * un mois ne se lisent pas dans une carte de cette largeur, alors que cinq
 * points hebdomadaires racontent la même chose. Le sous-titre dit toujours
 * ce qu'un point représente — une courbe dont on ignore le pas ne veut rien
 * dire.
 *
 * referenceDate() lit l'horloge de la machine qui exécute le code : le rendu
 * serveur et la première passe client peuvent calculer des semaines
 * différentes près de minuit ou entre deux fuseaux, ce qui provoque un vrai
 * écart d'hydratation (AUDIT_COMPLET.md P2-18). useHasMounted garantit que
 * les deux affichent d'abord la même courbe vide.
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

  // Semaine (phase 6 de la refonte de l'accueil) : sept colonnes, une par jour.
  const week = useMemo(() => {
    if (!mounted) return null;
    const active = appointments.filter((appointment) => appointment.status !== "cancelled");
    const todayId = dateId(referenceDate());
    const days = weekDatesFrom(startOfWeek(referenceDate())).map((date) => {
      const id = dateId(date);
      const count = active.filter((appointment) => appointment.date === id).length;
      const open = (hasCabinet(practiceMode) && daySlotsFor(availability, "cabinet", date).length > 0)
        || (visitsHomes(practiceMode) && daySlotsFor(availability, "home", date).length > 0);
      return {
        id,
        label: capitalize(weekdayFormatter.format(date)),
        fullLabel: fullDayFormatter.format(date),
        count,
        // Un jour sans horaires ni rendez-vous est « Fermé » ; avec un rendez-vous, il compte.
        closed: !open && count === 0,
        when: (id < todayId ? "past" : id === todayId ? "today" : "future") as "past" | "today" | "future",
      };
    });
    return { days, total: days.reduce((sum, day) => sum + day.count, 0), max: Math.max(1, ...days.map((day) => day.count)) };
  }, [mounted, appointments, availability, practiceMode]);

  const series = useMemo(() => {
    if (!mounted || period === "week") return [];
    const active = appointments.filter((appointment) => appointment.status !== "cancelled");
    const countBetween = (from: string, to: string) => active.filter((appointment) => appointment.date >= from && appointment.date <= to).length;
    const today = referenceDate();

    if (period === "month") {
      // Semaines calendaires du mois courant, bornées au mois : la dernière
      // semaine peut n'en compter que deux jours, et c'est juste ainsi.
      const first = new Date(today.getFullYear(), today.getMonth(), 1);
      const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      const points: Array<{ label: string; value: number }> = [];
      let cursor = startOfWeek(first);
      let index = 1;
      while (cursor <= last) {
        const days = weekDatesFrom(cursor).map(dateId).filter((id) => id >= dateId(first) && id <= dateId(last));
        if (days.length > 0) {
          points.push({ label: `S${index}`, value: countBetween(days[0], days[days.length - 1]) });
          index += 1;
        }
        cursor = new Date(cursor.getTime() + 7 * 24 * 60 * 60 * 1000);
      }
      return points;
    }

    return Array.from({ length: 12 }, (_, month) => {
      const start = new Date(today.getFullYear(), month, 1);
      const end = new Date(today.getFullYear(), month + 1, 0);
      return { label: capitalize(monthFormatter.format(start)), value: countBetween(dateId(start), dateId(end)) };
    });
  }, [mounted, appointments, period]);

  return (
    <DashboardCard
      icon="chartLine"
      title="Rendez-vous"
      subtitle={period === "week" ? (week ? `${week.total} cette semaine` : "Cette semaine") : subtitles[period]}
      action={<PeriodSelect value={period} onChange={setPeriod} label="Période du graphique" />}
    >
      {period === "week" ? (
        week ? <WeekColumns days={week.days} max={week.max} /> : <div className="h-[170px] max-sm:h-[120px]" />
      ) : (
        <RevenueChart
          data={series}
          title="Nombre de rendez-vous sur la période"
          ariaLabel="Nombre de rendez-vous sur la période"
          valueSuffix=""
          roundStep={2}
          // La courbe vit ici dans une carte bien plus étroite que la page
          // Statistiques : sans cette largeur minimale réduite, elle imposait un
          // défilement horizontal dans sa propre carte dès 1024 px.
          minWidthClassName="min-w-[320px]"
        />
      )}
    </DashboardCard>
  );
}

type WeekDay = { id: string; label: string; fullLabel: string; count: number; closed: boolean; when: "past" | "today" | "future" };

/**
 * Sept colonnes (maquette validée le 2026-12-08) : hauteur = nombre de
 * rendez-vous rapporté au jour le plus chargé, pas de barre pour zéro.
 * Orange foncé pour les jours passés et aujourd'hui, clair pour ceux à venir ;
 * aujourd'hui encadré, les jours fermés grisés avec « Fermé ».
 */
function WeekColumns({ days, max }: { days: WeekDay[]; max: number }) {
  return (
    <div>
      <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-animeo-muted" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-animeo" />Passés et aujourd’hui</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-animeo/35" />À venir</span>
      </p>
      <ol aria-label="Rendez-vous par jour, cette semaine" className="grid grid-cols-7 gap-1.5 px-1 sm:gap-3.5 sm:px-3">
        {days.map((day) => (
          <li
            key={day.id}
            data-testid="week-column"
            data-when={day.when}
            data-closed={day.closed || undefined}
            className={day.when === "today" ? "rounded-md outline-[1.5px] outline-offset-4 outline-animeo outline-solid" : ""}
          >
            <span className="sr-only">
              {day.fullLabel}{day.when === "today" ? " (aujourd’hui)" : ""} : {day.closed ? "fermé" : `${day.count} rendez-vous`}
            </span>
            <div aria-hidden="true" className="flex h-[170px] flex-col items-center justify-end border-b-[1.5px] border-animeo-border max-sm:h-[120px]">
              {day.closed ? (
                <span className="pb-1 text-xs text-animeo-subtle">Fermé</span>
              ) : (
                <>
                  <span data-testid="week-count" className="mb-1 text-[13px] font-semibold tabular-nums text-animeo-dark">{day.count}</span>
                  {day.count > 0 ? (
                    <span
                      data-testid="week-bar"
                      className={`block w-[70%] rounded-t-md sm:w-[56%] ${day.when === "future" ? "bg-animeo/35" : "bg-animeo"}`}
                      style={{ height: `calc(${day.count / max} * (100% - 1.5rem))` }}
                    />
                  ) : null}
                </>
              )}
            </div>
            <span aria-hidden="true" className={`mt-1.5 block text-center text-xs ${day.closed ? "text-animeo-subtle" : "text-animeo-text"}`}>
              {day.label}
              {day.when === "today" ? <span className="font-semibold text-animeo max-sm:hidden"> · auj.</span> : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
