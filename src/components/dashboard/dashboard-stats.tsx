"use client";

import { useMemo } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { Card } from "@/components/ui/card";
import { Icon, type IconName } from "@/components/ui/icon";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { formatEuros } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import { dateId, referenceDate, startOfWeek, weekDatesFrom } from "@/components/dashboard/dashboard-date";
import type { Appointment } from "@/data/appointments";

const dayInMs = 24 * 60 * 60 * 1000;
const shortDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const monthOnly = new Intl.DateTimeFormat("fr-FR", { month: "short" });

type Comparison = { delta: number; text: string };
type Kpi = { label: string; value: string; detail: string; icon: IconName; spark: number[] | null; comparison: Comparison | null };

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}

/** Le même quantième le mois précédent ; le dernier jour du mois s'il n'existe pas (31 mars → 28 février). */
export function sameDateLastMonth(today: Date): Date {
  const lastDayOfPreviousMonth = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
  return new Date(today.getFullYear(), today.getMonth() - 1, Math.min(today.getDate(), lastDayOfPreviousMonth), 12);
}

/** « 1–8 nov. », ou « 1 nov. » le premier du mois. */
function monthToDateLabel(date: Date): string {
  return date.getDate() === 1 ? shortDate.format(date) : `1–${date.getDate()} ${monthOnly.format(date)}`;
}

/** Sept jours répartis du 1er du mois à `date` inclus : le cumul se lit comme une courbe qui monte. */
function monthSamples(date: Date): string[] {
  const last = date.getDate();
  return Array.from({ length: 7 }, (_, index) => {
    const day = 1 + Math.round((index * (last - 1)) / 6);
    return dateId(new Date(date.getFullYear(), date.getMonth(), day, 12));
  });
}

function signed(delta: number, format: (value: number) => string): string {
  if (delta === 0) return "=";
  return `${delta > 0 ? "+" : "−"}${format(Math.abs(delta))}`;
}

/**
 * Chiffres clés de l'accueil (refonte, phase 6, maquette validée le
 * 2026-12-08). Chacun a sa courbe sur sept points et se compare à la même
 * date le mois dernier : en vert quand il monte, en gris sinon. Les chiffres
 * « du mois » comptent du 1er à aujourd'hui, pour que la comparaison avec
 * « 1–8 nov. » compare des durées égales.
 *
 * Tout dépend de l'horloge du navigateur : calculé après l'hydratation.
 */
export function DashboardStats({ firstVisits }: { /** Voir firstVisitsSince : même compte que les statistiques. */ firstVisits: string[] }) {
  const { appointments } = useAppointments();
  const currentUser = useCurrentUser();
  const mounted = useHasMounted();
  const canViewFinances = hasPermission(currentUser, "VIEW_FINANCES");

  const cards = useMemo<Kpi[]>(() => {
    const today = referenceDate();
    const todayId = dateId(today);
    const previous = sameDateLastMonth(today);
    const previousId = dateId(previous);
    const active = appointments.filter((appointment) => appointment.status !== "cancelled");
    const honoured = active.filter((appointment) => appointment.status === "confirmed" || appointment.status === "completed");

    const countBetween = (from: string, to: string) => active.filter((appointment) => appointment.date >= from && appointment.date <= to).length;
    const revenueBetween = (from: string, to: string) => honoured
      .filter((appointment: Appointment) => appointment.date >= from && appointment.date <= to)
      .reduce((sum, appointment) => sum + appointment.price, 0);
    const newClientsBetween = (from: string, to: string) => firstVisits.filter((day) => day >= from && day <= to).length;

    const monthStart = `${todayId.slice(0, 7)}-01`;
    const previousMonthStart = `${previousId.slice(0, 7)}-01`;
    const weekStart = startOfWeek(today);
    const weekIds = weekDatesFrom(weekStart).map(dateId);
    const previousWeekStart = startOfWeek(previous);
    const previousWeekIds = weekDatesFrom(previousWeekStart).map(dateId);

    const todayCount = countBetween(todayId, todayId);
    const weekCount = countBetween(weekIds[0], weekIds[6]);
    const monthCount = countBetween(monthStart, todayId);
    const newClients = newClientsBetween(monthStart, todayId);
    const revenue = revenueBetween(monthStart, todayId);
    const monthRange = `vs ${monthToDateLabel(previous)}`;
    const count = (value: number) => String(value);
    const compare = (current: number, before: number, suffix: string, format: (value: number) => string = count): Comparison => ({
      delta: current - before,
      text: `${signed(current - before, format)} ${suffix}`,
    });

    const kpis: Kpi[] = [
      {
        label: "Aujourd’hui", value: String(todayCount), detail: "rendez-vous", icon: "calendarCheck",
        spark: Array.from({ length: 7 }, (_, index) => { const id = dateId(addDays(today, index - 6)); return countBetween(id, id); }),
        comparison: compare(todayCount, countBetween(previousId, previousId), `vs ${shortDate.format(previous)}`),
      },
      {
        label: "Cette semaine", value: String(weekCount), detail: "du lundi au dimanche", icon: "agenda",
        spark: Array.from({ length: 7 }, (_, index) => {
          const start = new Date(weekStart.getTime() - (6 - index) * 7 * dayInMs);
          const ids = weekDatesFrom(start).map(dateId);
          return countBetween(ids[0], ids[6]);
        }),
        comparison: compare(weekCount, countBetween(previousWeekIds[0], previousWeekIds[6]), `vs sem. du ${shortDate.format(previousWeekStart)}`),
      },
      {
        label: "Ce mois-ci", value: String(monthCount), detail: "depuis le 1er", icon: "calendar",
        spark: monthSamples(today).map((id) => countBetween(monthStart, id)),
        comparison: compare(monthCount, countBetween(previousMonthStart, previousId), monthRange),
      },
      {
        label: "Nouveaux clients", value: String(newClients), detail: "ce mois-ci", icon: "userPlus",
        spark: monthSamples(today).map((id) => newClientsBetween(monthStart, id)),
        comparison: compare(newClients, newClientsBetween(previousMonthStart, previousId), monthRange),
      },
    ];
    // Les demandes en attente n'y sont pas : la carte « Demandes en attente »
    // les nomme une à une. Une donnée montrée deux fois fait douter des autres.
    if (canViewFinances) {
      kpis.push({
        label: "Chiffre d’affaires", value: formatEuros(revenue), detail: "ce mois-ci, rendez-vous confirmés et réalisés", icon: "euro",
        spark: monthSamples(today).map((id) => revenueBetween(monthStart, id)),
        comparison: compare(revenue, revenueBetween(previousMonthStart, previousId), monthRange, formatEuros),
      });
    }
    if (!mounted) return kpis.map((kpi) => ({ ...kpi, spark: null, comparison: null }));
    return kpis;
  }, [appointments, firstVisits, canViewFinances, mounted]);

  return (
    // Une seule bande : ces chiffres se lisent ensemble, d'un balayage. Les
    // filets entre cellules viennent du fond de la grille (gap-px).
    <Card className="h-full overflow-hidden p-0">
      <dl className={`grid grid-cols-2 gap-px bg-animeo-border-soft ${cards.length === 5 ? "sm:grid-cols-6 xl:grid-cols-5" : "sm:grid-cols-4"}`}>
        {cards.map((card, index) => (
          // Cinq chiffres sur deux colonnes (téléphone) : le dernier prend la
          // largeur. Sur tablette, trois puis deux : aucune case vide.
          <KpiCell key={card.label} {...card} wide={cards.length === 5 && index === 4} className={cards.length < 5 ? "" : index < 3 ? "sm:col-span-2 xl:col-span-1" : "sm:col-span-3 xl:col-span-1"} />
        ))}
      </dl>
    </Card>
  );
}

/**
 * Cellule à structure **fixe** : libellé sur une ligne, chiffre et courbe,
 * détail, puis comparaison. Les chiffres tombent tous à la même hauteur.
 */
function KpiCell({ label, value, detail, icon, spark, comparison, wide, className }: Kpi & { wide: boolean; className: string }) {
  const up = comparison !== null && comparison.delta > 0;
  return (
    <div data-testid="kpi-card" className={`flex flex-col bg-animeo-surface px-[var(--dashboard-card-padding)] py-3 sm:py-4 ${wide ? "max-sm:col-span-2" : ""} ${className}`}>
      <dt className="flex items-center gap-1.5 text-xs font-bold text-animeo-muted sm:text-sm">
        {/* Cinq colonnes sur un petit écran d'ordinateur : le libellé entier passe avant l'icône. */}
        <Icon name={icon} className="h-4 w-4 shrink-0 xl:max-[1400px]:hidden" />
        <span className="truncate">{label}</span>
      </dt>
      <dd className="mt-1 flex items-end justify-between gap-3 sm:mt-1.5">
        <span data-testid="kpi-value" className="shrink-0 whitespace-nowrap text-xl font-black leading-none tabular-nums text-animeo-dark sm:text-[28px]">{value}</span>
        {spark ? <Sparkline points={spark} className={wide ? "" : "max-sm:hidden"} /> : null}
      </dd>
      <dd className="mt-1 text-xs text-animeo-muted sm:mt-1.5">{detail}</dd>
      {comparison ? (
        <dd className="mt-auto pt-2">
          <span
            data-testid="kpi-comparison"
            data-trend={up ? "up" : comparison.delta < 0 ? "down" : "equal"}
            className={`inline-flex max-w-full items-start gap-1 rounded-xl px-2 py-0.5 text-xs font-medium tabular-nums ${up ? "bg-animeo-positive-soft text-animeo-positive" : "bg-animeo-bg text-animeo-muted"}`}
          >
            {/* Icônes et non caractères « ↗ » : l'iPad les dessine en émojis. */}
            {up ? <ArrowUpRight aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : comparison.delta < 0 ? <ArrowDownRight aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : null}
            <span className="min-w-0">{comparison.text}</span>
          </span>
        </dd>
      ) : null}
    </div>
  );
}

/** Courbe de sept points, sans axe : la tendance, pas les valeurs (elles sont dans le chiffre et la comparaison). */
function Sparkline({ points, className = "" }: { points: number[]; className?: string }) {
  const width = 90;
  const height = 26;
  const max = Math.max(...points, 1);
  const path = points
    .map((point, index) => `${((index * width) / (points.length - 1)).toFixed(1)},${(height - 2 - (point / max) * (height - 4)).toFixed(1)}`)
    .join(" ");
  return (
    <svg data-testid="kpi-sparkline" aria-hidden="true" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={`min-w-0 max-w-[90px] flex-1 text-animeo ${className}`}>
      <polyline points={path} fill="none" stroke="currentColor" strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
