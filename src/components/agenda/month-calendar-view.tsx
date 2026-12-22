"use client";

import { useEffect, useRef, useState } from "react";
import { useHandheld } from "@/components/ui/use-handheld";

import { getDayAgenda, type DayItem, type DayItemKind } from "@/lib/agenda-aggregation";
import type { Appointment } from "@/data/appointments";
import type { AvailabilitySettings } from "@/data/settings";
import type { Tour } from "@/data/tours";

export type MonthFilter = "all" | DayItemKind;

export const filterOptions: Array<{ id: MonthFilter; label: string }> = [
  { id: "all", label: "Tous" },
  { id: "cabinet", label: "Cabinet" },
  { id: "domicile", label: "Domicile" },
  { id: "pending", label: "En attente" },
  { id: "tournee", label: "En secteur" },
];

/** « En secteur » : les interventions et les rendez-vous pris pendant elles, qui restent aussi des domiciles. */
export function matchesFilter(filter: MonthFilter, item: { kind: string; sector?: boolean }): boolean {
  return filter === "all" || filter === item.kind || (filter === "tournee" && Boolean(item.sector));
}

export const kindDotColor: Record<DayItemKind, string> = {
  cabinet: "bg-place-cabinet",
  domicile: "bg-place-home",
  pending: "bg-animeo-accent",
  tournee: "bg-place-sector",
};

const compactEventStyles: Record<DayItemKind, string> = {
  cabinet: "border-place-cabinet bg-place-cabinet-soft text-place-cabinet-text max-xl:bg-[color-mix(in_srgb,var(--place-cabinet)_24%,var(--theme-surface))] handheld:bg-place-cabinet-solid handheld:text-white",
  domicile: "border-place-home bg-place-home-soft text-place-home-text max-xl:bg-[color-mix(in_srgb,var(--place-home)_24%,var(--theme-surface))] handheld:bg-place-home-solid handheld:text-white",
  pending: "border-animeo-accent bg-animeo-accent/12 text-animeo-warning handheld:border handheld:bg-animeo-warning-soft",
  tournee: "border-place-sector bg-place-sector-soft text-place-sector-text max-xl:bg-[color-mix(in_srgb,var(--place-sector)_24%,var(--theme-surface))] handheld:bg-place-sector-solid handheld:text-white",
};

const weekDayLabels = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

export function getMonthGridDays(monthDate: Date): Date[] {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstOfMonth = new Date(year, month, 1, 12);
  const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;
  const start = new Date(year, month, 1 - mondayOffset, 12);

  return Array.from({ length: totalCells }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index, 12));
}

function sameDay(first: Date, second: Date) {
  return first.getFullYear() === second.getFullYear() && first.getMonth() === second.getMonth() && first.getDate() === second.getDate();
}

export function CompactAppointment({ item }: { item: DayItem }) {
  return (
    <div className={`truncate rounded-[4px] border-l-2 px-1.5 py-0.5 text-[11px] font-bold leading-tight max-xl:rounded-md max-xl:font-semibold max-sm:text-clip max-sm:border-l-0 max-sm:px-1 max-sm:text-[10px] handheld:h-[18px] handheld:shrink-0 handheld:rounded-[5px] handheld:border-l-0 handheld:px-1 handheld:text-clip handheld:text-[11px] handheld:leading-[14px] ${compactEventStyles[item.sector ? "tournee" : item.kind]}`}>
      <span className="font-black max-lg:hidden handheld:hidden">{item.start}</span> {item.title}
    </div>
  );
}

type MonthDayCellProps = {
  date: Date;
  monthDate: Date;
  appointments: Appointment[];
  tours: Tour[];
  availability: AvailabilitySettings;
  filter: MonthFilter;
  isSelected: boolean;
  onSelect: (date: Date) => void;
  /** Étiquettes montrées avant « +N ». */
  limit?: number;
};

export function MonthDayCell({ date, monthDate, appointments, tours, availability, filter, isSelected, onSelect, limit = 3 }: MonthDayCellProps) {
  const inCurrentMonth = date.getMonth() === monthDate.getMonth();
  const isToday = sameDay(date, new Date());
  const agenda = getDayAgenda(date, appointments, tours, availability);
  const items = agenda.items.filter((item) => matchesFilter(filter, item));
  const visibleItems = items.slice(0, limit);
  const hiddenCount = items.length - visibleItems.length;

  return (
    <button
      type="button"
      onClick={() => onSelect(date)}
      aria-label={`Voir le détail du ${date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}`}
      className={`flex min-h-[92px] flex-col max-xl:min-w-0 gap-1 border-b border-r border-animeo-border-soft p-1.5 text-left transition last:border-r-0 max-xl:rounded-xl max-xl:border-0 max-sm:gap-0.5 max-sm:p-0.5 max-sm:pt-1 handheld:min-h-[108px] handheld:gap-[3px] handheld:p-[3px] handheld:pt-1 focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-animeo-dark ${
        isSelected ? "bg-animeo-soft max-xl:ring-2 max-xl:ring-inset max-xl:ring-animeo" : agenda.isClosed ? "bg-animeo-surface-alt hover:bg-animeo-bg" : "bg-white hover:bg-animeo-bg max-xl:hover:bg-animeo-soft"
      } ${!inCurrentMonth ? "opacity-45" : ""}`}
    >
      <div className="flex items-center justify-between gap-1 max-xl:justify-center">
        <span className={`flex h-6 w-6 items-center justify-center rounded-lg text-xs font-black max-xl:h-7 max-xl:w-7 max-xl:rounded-full max-xl:text-[13px] ${isToday ? "bg-animeo text-white" : "text-animeo-dark"}`}>
          {date.getDate()}
        </span>
        {agenda.count > 0 ? <span className="text-[11px] font-extrabold text-animeo-muted max-xl:hidden">{agenda.count}</span> : null}
      </div>

      {agenda.isClosed ? (
        <span className="mt-1 text-[11px] font-medium text-animeo-subtle max-sm:mt-0 max-sm:text-center max-sm:text-[10px] handheld:sr-only">Fermé</span>
      ) : null}
      {items.length > 0 ? (
        <div className="flex flex-col gap-0.5 max-xl:min-w-0 handheld:gap-[3px]">
          {visibleItems.map((item) => <CompactAppointment key={item.id} item={item} />)}
          {hiddenCount > 0 ? <span className="px-1.5 text-[11px] font-extrabold text-animeo max-sm:px-1 max-sm:text-center handheld:text-center handheld:font-semibold handheld:leading-[14px] handheld:text-animeo-muted">+<span className="max-sm:hidden handheld:hidden"> </span>{hiddenCount}<span className="max-sm:hidden handheld:hidden"> autre{hiddenCount > 1 ? "s" : ""}</span></span> : null}
        </div>
      ) : null}
    </button>
  );
}

type MonthCalendarViewProps = {
  monthDate: Date;
  appointments: Appointment[];
  tours: Tour[];
  availability: AvailabilitySettings;
  filter: MonthFilter;
  selectedDay: Date | null;
  onSelectDay: (date: Date) => void;
};

export function MonthCalendarView({ monthDate, appointments, tours, availability, filter, selectedDay, onSelectDay }: MonthCalendarViewProps) {
  const days = getMonthGridDays(monthDate);
  const handheld = useHandheld();
  const gridRef = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(3);
  const rows = days.length / 7;
  // Au doigt, le mois remplit l'écran : une case haute (tablette) montre plus
  // d'étiquettes. Numéro 32 px, étiquette 21 px, « +N » 14 px.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || !handheld) return;
    const observer = new ResizeObserver(() => setLimit(Math.max(3, Math.floor(((grid.clientHeight - 4 * (rows - 1)) / rows - 50) / 21))));
    observer.observe(grid);
    return () => observer.disconnect();
  }, [handheld, rows]);

  return (
    <div className="overflow-hidden rounded-2xl border border-animeo-border-soft max-xl:rounded-none max-xl:border-0 max-xl:p-0.5 handheld:flex handheld:min-h-[calc(100dvh-var(--page-bar-h)-var(--bottom-nav-top)-1.5rem)] handheld:flex-col">
      <div className="grid grid-cols-7 border-b border-animeo-border-soft bg-animeo-surface-alt max-xl:gap-1 max-xl:border-b-0 max-xl:bg-transparent">
        {weekDayLabels.map((label) => (
          <span key={label} className="border-r border-animeo-border-soft px-2 py-2 text-center text-xs font-medium text-animeo-muted last:border-r-0 max-xl:border-r-0 max-xl:lowercase max-sm:px-0 max-sm:text-[11px]">
            {label}
          </span>
        ))}
      </div>
      <div ref={gridRef} className="swipe-follow grid grid-cols-7 max-xl:gap-1 handheld:flex-1 handheld:auto-rows-fr">
        {days.map((date) => (
          <MonthDayCell
            key={date.toISOString()}
            date={date}
            monthDate={monthDate}
            appointments={appointments}
            tours={tours}
            availability={availability}
            filter={filter}
            isSelected={Boolean(selectedDay && sameDay(date, selectedDay))}
            onSelect={onSelectDay}
            limit={handheld ? limit : 3}
          />
        ))}
      </div>
    </div>
  );
}
