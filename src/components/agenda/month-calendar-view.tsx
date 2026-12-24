"use client";

import { useEffect, useRef, useState } from "react";
import { useHandheld } from "@/components/ui/use-handheld";

import { getDayAgenda, type DayItem, type DayItemKind } from "@/lib/agenda-aggregation";
import { useServiceLook } from "@/components/agenda/use-service-look";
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
  cabinet: "bg-place-cabinet-solid text-white",
  domicile: "bg-place-home-solid text-white",
  pending: "border border-dashed border-animeo-accent bg-animeo-warning-soft text-animeo-warning",
  tournee: "bg-place-sector-solid text-white",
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

/** `onOpen` : l'étiquette devient un bouton qui ouvre le rendez-vous. */
export function CompactAppointment({ item, onOpen }: { item: DayItem; onOpen?: () => void }) {
  const look = useServiceLook();
  const Tag = onOpen ? "button" : "div";
  return (
    <Tag
      {...(onOpen ? { type: "button" as const, onClick: onOpen, "aria-label": `Ouvrir le rendez-vous de ${item.title}, ${item.start}` } : {})}
      style={item.kind === "cabinet" || item.kind === "domicile" ? look(item.serviceName) : undefined}
      className={`${onOpen ? "pointer-events-auto text-left transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-animeo-dark focus-visible:ring-offset-1" : ""} truncate rounded-[5px] px-1.5 py-0.5 text-[11px] font-semibold leading-tight max-sm:text-clip max-sm:px-1 max-sm:text-[10px] handheld:h-[18px] handheld:shrink-0 handheld:px-1 handheld:text-clip handheld:text-[11px] handheld:leading-[14px] ${compactEventStyles[item.sector ? "tournee" : item.kind]}`}
    >
      <span className="font-black max-lg:hidden handheld:hidden">{item.start}</span> {item.title}
    </Tag>
  );
}

type MonthDayCellProps = {
  date: Date;
  monthDate: Date;
  appointments: Appointment[];
  tours: Tour[];
  availability: AvailabilitySettings;
  filter: MonthFilter;
  onSelect: (date: Date) => void;
  /** Absent au doigt : une étiquette de 18 px y est trop petite, toute la case ouvre la journée. */
  onOpenAppointment?: (appointmentId: string) => void;
  /** Étiquettes montrées avant « +N ». */
  limit?: number;
};

export function MonthDayCell({ date, monthDate, appointments, tours, availability, filter, onSelect, onOpenAppointment, limit = 3 }: MonthDayCellProps) {
  const inCurrentMonth = date.getMonth() === monthDate.getMonth();
  const isToday = sameDay(date, new Date());
  const agenda = getDayAgenda(date, appointments, tours, availability);
  const items = agenda.items.filter((item) => matchesFilter(filter, item));
  const visibleItems = items.slice(0, limit);
  const hiddenCount = items.length - visibleItems.length;

  return (
    <div
      className={`relative flex min-h-[104px] min-w-0 flex-col gap-1 rounded-[10px] p-1.5 text-left transition max-sm:gap-0.5 max-sm:p-0.5 max-sm:pt-1 handheld:min-h-[108px] handheld:gap-[3px] handheld:p-[3px] handheld:pt-1 ${
        agenda.isClosed ? "bg-animeo-surface/45 hover:bg-animeo-soft" : "bg-white hover:bg-animeo-soft"
      } ${!inCurrentMonth ? "opacity-45" : ""}`}
    >
      {/* Le bouton de la journée couvre la case ; les étiquettes passent dessus. */}
      <button
        type="button"
        onClick={() => onSelect(date)}
        aria-label={`Ouvrir la journée du ${date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}`}
        className="absolute inset-0 rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-animeo-dark"
      />
      <div className="pointer-events-none relative flex items-center justify-center gap-1">
        <span className={`flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-black tabular-nums ${isToday ? "bg-animeo text-white" : "text-animeo-dark"}`}>
          {date.getDate()}
        </span>
        {agenda.count > 0 ? <span className="absolute right-0.5 text-[11px] font-medium text-animeo-muted max-xl:hidden">{agenda.count}</span> : null}
      </div>

      {agenda.isClosed ? (
        <span className="pointer-events-none relative text-center text-[11px] font-medium text-animeo-muted max-sm:text-[10px] handheld:sr-only">Fermé</span>
      ) : null}
      {items.length > 0 ? (
        <div className="pointer-events-none relative flex min-w-0 flex-col gap-0.5 handheld:gap-[3px]">
          {visibleItems.map((item) => {
            const { appointmentId } = item;
            return <CompactAppointment key={item.id} item={item} onOpen={onOpenAppointment && appointmentId ? () => onOpenAppointment(appointmentId) : undefined} />;
          })}
          {hiddenCount > 0 ? <span className="px-1.5 text-[11px] font-extrabold text-animeo max-sm:px-1 max-sm:text-center handheld:text-center handheld:font-semibold handheld:leading-[14px] handheld:text-animeo-muted">+<span className="max-sm:hidden handheld:hidden"> </span>{hiddenCount}<span className="max-sm:hidden handheld:hidden"> autre{hiddenCount > 1 ? "s" : ""}</span></span> : null}
        </div>
      ) : null}
    </div>
  );
}

type MonthCalendarViewProps = {
  monthDate: Date;
  appointments: Appointment[];
  tours: Tour[];
  availability: AvailabilitySettings;
  filter: MonthFilter;
  onSelectDay: (date: Date) => void;
  onOpenAppointment: (appointmentId: string) => void;
};

export function MonthCalendarView({ monthDate, appointments, tours, availability, filter, onSelectDay, onOpenAppointment }: MonthCalendarViewProps) {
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
    <div className="p-0.5 handheld:flex handheld:min-h-[calc(100dvh-var(--page-bar-h)-var(--bottom-nav-top)-1.5rem)] handheld:flex-col">
      <div className="grid grid-cols-7 gap-1">
        {weekDayLabels.map((label) => (
          <span key={label} className="px-2 py-2 text-center text-xs font-medium lowercase text-animeo-muted max-sm:px-0 max-sm:text-[11px]">
            {label}
          </span>
        ))}
      </div>
      <div ref={gridRef} className="swipe-follow grid grid-cols-7 gap-1 handheld:flex-1 handheld:auto-rows-fr">
        {days.map((date) => (
          <MonthDayCell
            key={date.toISOString()}
            date={date}
            monthDate={monthDate}
            appointments={appointments}
            tours={tours}
            availability={availability}
            filter={filter}
            onSelect={onSelectDay}
            onOpenAppointment={handheld ? undefined : onOpenAppointment}
            limit={handheld ? limit : 3}
          />
        ))}
      </div>
    </div>
  );
}
