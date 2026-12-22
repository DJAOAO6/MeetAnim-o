"use client";

import { useEffect, useId, useState } from "react";
import { Calendar, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Columns3, Grid3x3, LayoutGrid, Menu, SlidersHorizontal, X, type LucideIcon } from "lucide-react";
import { AgendaDisplaySettings } from "@/components/agenda/agenda-display-menu";
import type { AgendaViewMode } from "@/components/agenda/agenda-view-switcher";
import { filterOptions, getMonthGridDays, type MonthFilter } from "@/components/agenda/month-calendar-view";
import { useAppointments } from "@/components/appointments/appointments-context";
import { HandheldPageBar, pageBarButtonClassName } from "@/components/layout/handheld-page-bar";
import { MobileSearchButton } from "@/components/search/header-search";
import { Modal } from "@/components/ui/modal";
import { OverlayPortal } from "@/components/ui/overlay-portal";
import { useClosingTransition } from "@/components/ui/use-presence";
import { useModalFocusTrap } from "@/components/ui/use-modal-focus-trap";
import { dateId } from "@/lib/agenda-aggregation";
import type { AgendaDisplay } from "@/lib/agenda-display";
import { capitalizeFirst } from "@/lib/format";
import { lockPageScroll } from "@/lib/scroll-lock";

const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "long" });
const shortMonthFormat = new Intl.DateTimeFormat("fr-FR", { month: "short" });
const monthYearFormat = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const fullDayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** « Décembre », « Janvier 2027 », « Nov. – déc. » pour une semaine à cheval. */
function periodTitle(first: Date, last: Date): string {
  const year = last.getFullYear() === new Date().getFullYear() ? "" : ` ${last.getFullYear()}`;
  if (first.getMonth() === last.getMonth()) return `${capitalizeFirst(monthFormat.format(last))}${year}`;
  return `${capitalizeFirst(shortMonthFormat.format(first))} – ${shortMonthFormat.format(last)}${year}`;
}

const VIEWS: Array<{ id: AgendaViewMode; label: string; icon: LucideIcon }> = [
  { id: "day", label: "Jour", icon: CalendarDays },
  { id: "week", label: "Semaine", icon: Columns3 },
  { id: "month", label: "Mois", icon: Grid3x3 },
  { id: "year", label: "Année", icon: LayoutGrid },
];

/**
 * Barre de l'agenda au doigt (lot 2, maquette validée) : les vues, le mois
 * qui déplie le calendrier, la recherche et le retour à aujourd'hui. Une
 * seule rangée, tout le reste de l'écran est à la grille.
 */
export function AgendaHandheldBar({ view, onViewChange, dates, year, onShiftYear, onPickDate, onToday, display, onDisplayChange, filter, onFilterChange }: {
  view: AgendaViewMode;
  onViewChange: (view: AgendaViewMode) => void;
  /** Premier et dernier jour affichés (le 1er du mois, deux fois, en vue Mois). */
  dates: [Date, Date];
  year: number;
  onShiftYear: (delta: number) => void;
  onPickDate: (date: Date) => void;
  onToday: () => void;
  display: AgendaDisplay;
  onDisplayChange: (next: AgendaDisplay) => void;
  filter: MonthFilter;
  onFilterChange: (next: MonthFilter) => void;
}) {
  const [sheet, setSheet] = useState<"views" | "settings" | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const title = view === "year" ? String(year) : periodTitle(dates[0], dates[1]);
  const activeFilter = filter === "all" ? null : filterOptions.find((option) => option.id === filter);

  return (
    <>
      <HandheldPageBar>
        <button type="button" onClick={() => setSheet("views")} aria-haspopup="dialog" aria-label="Vues et affichage de l’agenda" className={pageBarButtonClassName}>
          <Menu aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
        </button>

        {view === "year" ? (
          <div className="flex min-w-0 flex-1 items-center">
            <button type="button" onClick={() => onShiftYear(-1)} aria-label="Afficher l’année précédente" className={pageBarButtonClassName}><ChevronLeft aria-hidden="true" className="h-5 w-5" /></button>
            <h2 className="px-1 text-[22px] font-semibold tabular-nums tracking-tight text-animeo-dark">{title}</h2>
            <button type="button" onClick={() => onShiftYear(1)} aria-label="Afficher l’année suivante" className={pageBarButtonClassName}><ChevronRight aria-hidden="true" className="h-5 w-5" /></button>
          </div>
        ) : (
          <h2 className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={calendarOpen}
              className="flex h-11 max-w-full items-center gap-1.5 rounded-full px-2 text-[22px] font-semibold tracking-tight text-animeo-dark active:bg-animeo-soft focus-visible:outline-2 focus-visible:outline-animeo-dark"
            >
              <span className="truncate">{title}</span>
              <span className="sr-only">, choisir une date</span>
              <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0" />
            </button>
          </h2>
        )}

        <MobileSearchButton className={pageBarButtonClassName} />
        <button type="button" onClick={onToday} aria-label="Aujourd’hui" className={pageBarButtonClassName}>
          <span aria-hidden="true" className="relative flex h-6 w-6 items-center justify-center">
            <Calendar className="absolute inset-0 h-6 w-6" strokeWidth={1.75} />
            <span suppressHydrationWarning className="relative mt-[7px] text-[10px] font-extrabold leading-none tabular-nums">{new Date().getDate()}</span>
          </span>
        </button>
      </HandheldPageBar>

      {activeFilter ? (
        // Un filtre actif se voit et s'enlève : sans lui, l'agenda paraîtrait vide.
        <div className="hidden pb-2 handheld:block">
          <button type="button" onClick={() => onFilterChange("all")} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-animeo-soft px-4 text-sm font-semibold text-animeo-dark">
            <span className="sr-only">Retirer le filtre : </span>
            {activeFilter.label} seulement
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {sheet ? (
        <Modal size="sm" title={sheet === "views" ? "Affichage de l’agenda" : "Heures affichées et couleurs"} onClose={() => setSheet(null)}>
          {sheet === "views" ? (
            <div className="-mx-2 -my-1 grid">
              {VIEWS.map(({ id, label, icon: ViewIcon }) => {
                const active = view === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setSheet(null); if (!active) onViewChange(id); }}
                    className={`flex min-h-[52px] items-center gap-3.5 rounded-2xl px-3.5 text-left text-base font-medium ${active ? "bg-[var(--theme-sidebar-active-bg)] text-[var(--theme-sidebar-active-text)]" : "text-animeo-dark active:bg-animeo-bg"}`}
                  >
                    <ViewIcon aria-hidden="true" className="h-[22px] w-[22px] shrink-0" strokeWidth={1.75} />
                    <span className="flex-1">{label}</span>
                    {active ? <Check aria-hidden="true" className="h-5 w-5" /> : null}
                  </button>
                );
              })}
              <span aria-hidden="true" className="mx-3.5 my-2 h-px bg-animeo-border-soft" />
              <button type="button" onClick={() => setSheet("settings")} className="flex min-h-[52px] items-center gap-3.5 rounded-2xl px-3.5 text-left text-base font-medium text-animeo-dark active:bg-animeo-bg">
                <SlidersHorizontal aria-hidden="true" className="h-[22px] w-[22px] shrink-0" strokeWidth={1.75} />
                Heures affichées et couleurs
              </button>
            </div>
          ) : (
            <AgendaDisplaySettings value={display} onChange={onDisplayChange} filter={filter} onFilterChange={onFilterChange} />
          )}
        </Modal>
      ) : null}

      {calendarOpen ? (
        <CalendarPanel
          dates={dates}
          view={view}
          onClose={() => setCalendarOpen(false)}
          onPick={(date) => { setCalendarOpen(false); onPickDate(date); }}
        />
      ) : null}
    </>
  );
}

const weekdayInitials = [["L", "Lundi"], ["M", "Mardi"], ["M", "Mercredi"], ["J", "Jeudi"], ["V", "Vendredi"], ["S", "Samedi"], ["D", "Dimanche"]] as const;

/** Calendrier du mois qui descend du haut ; un point sous les jours qui ont un rendez-vous. */
function CalendarPanel({ dates, view, onPick, onClose }: { dates: [Date, Date]; view: AgendaViewMode; onPick: (date: Date) => void; onClose: () => void }) {
  const { closing, close } = useClosingTransition(onClose);
  const panelRef = useModalFocusTrap<HTMLElement>(close);
  const titleId = useId();
  const [month, setMonth] = useState(() => new Date(dates[0].getFullYear(), dates[0].getMonth(), 1, 12));
  const { appointments, ensureRange } = useAppointments();
  const days = getMonthGridDays(month);
  const from = dateId(days[0]);
  const to = dateId(days[days.length - 1]);
  useEffect(() => { void ensureRange(from, to); }, [ensureRange, from, to]);
  useEffect(() => lockPageScroll(), []);

  const busy = new Set(appointments.filter((appointment) => appointment.status !== "cancelled").map((appointment) => appointment.date.slice(0, 10)));
  const todayId = dateId(new Date());
  const [firstId, lastId] = [dateId(dates[0]), dateId(dates[1])];
  const shift = (delta: number) => setMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1, 12));

  return (
    <OverlayPortal>
      <div data-closing={closing || undefined} role="presentation" className="anim-veil fixed inset-0 z-[70] bg-animeo-veil/45" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
        <section
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          data-testid="agenda-calendar-panel"
          className="anim-drop absolute inset-x-0 top-0 rounded-b-[28px] bg-animeo-surface px-3 pb-4 pt-[env(safe-area-inset-top)] shadow-[0_24px_60px_rgb(var(--theme-shadow-rgb)/0.25)] outline-none md:left-[calc(var(--sidebar-width,88px)+2*var(--layout-gap))] md:right-auto md:w-[26rem]"
        >
          <div className="flex h-14 items-center gap-1">
            <h2 id={titleId} className="min-w-0 flex-1">
              <button type="button" onClick={close} aria-expanded="true" className="flex h-11 max-w-full items-center gap-1.5 rounded-full px-3 text-[22px] font-semibold tracking-tight text-animeo-dark active:bg-animeo-soft">
                <span className="truncate" aria-live="polite">{capitalizeFirst(monthYearFormat.format(month))}</span>
                <span className="sr-only">, fermer le calendrier</span>
                <ChevronUp aria-hidden="true" className="h-5 w-5 shrink-0" />
              </button>
            </h2>
            <button type="button" onClick={() => shift(-1)} aria-label="Mois précédent" className={pageBarButtonClassName}><ChevronLeft aria-hidden="true" className="h-5 w-5" /></button>
            <button type="button" onClick={() => shift(1)} aria-label="Mois suivant" className={pageBarButtonClassName}><ChevronRight aria-hidden="true" className="h-5 w-5" /></button>
          </div>
          <div className="grid grid-cols-7 text-center">
            {weekdayInitials.map(([initial, name]) => (
              <span key={name} className="pb-1 text-xs text-animeo-muted"><span aria-hidden="true">{initial}</span><span className="sr-only">{name}</span></span>
            ))}
            {days.map((day) => {
              const id = dateId(day);
              const outside = day.getMonth() !== month.getMonth();
              const chosen = view === "day" && id === firstId;
              const inWeek = view === "week" && id >= firstId && id <= lastId;
              const today = id === todayId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onPick(day)}
                  aria-label={`${fullDayFormat.format(day)}${busy.has(id) ? ", rendez-vous" : ""}`}
                  aria-current={chosen ? "date" : undefined}
                  data-outside-month={outside ? "" : undefined}
                  className={`relative mx-auto flex h-11 w-11 items-center justify-center rounded-full text-[15px] font-medium tabular-nums transition active:bg-animeo-soft ${chosen ? "bg-animeo text-white" : today ? "text-animeo ring-2 ring-inset ring-animeo" : inWeek ? "bg-animeo-soft text-animeo-dark" : outside ? "text-animeo-subtle" : "text-animeo-dark"}`}
                >
                  {day.getDate()}
                  {busy.has(id) ? <span aria-hidden="true" className={`absolute bottom-1 h-[5px] w-[5px] rounded-full ${chosen ? "bg-current" : "bg-animeo"}`} /> : null}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </OverlayPortal>
  );
}
