"use client";

import { useMemo, useState } from "react";
import { Building2, ChevronLeft, ChevronRight, House } from "lucide-react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { dateId, referenceDate } from "@/components/dashboard/dashboard-date";
import { useServiceLook } from "@/components/agenda/use-service-look";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/icon-button";
import { tourRunsOnDate, weekdayLabelFor } from "@/lib/tour-schedule";
import type { Tour, TourAppointment } from "@/data/tours";

type AgendaSidePanelProps = {
  weekDates: Date[];
  tours: Tour[];
  tourAppointments: Record<string, TourAppointment[]>;
  onSelectDate: (date: Date) => void;
};

// Mêmes blocs que la grille : blancs, sans trait.
const tileClass = "rounded-[10px] bg-animeo-surface p-4";

const weekDayLabels = ["L", "M", "M", "J", "V", "S", "D"];

function sameDay(first: Date, second: Date) {
  return first.getFullYear() === second.getFullYear()
    && first.getMonth() === second.getMonth()
    && first.getDate() === second.getDate();
}

function getCalendarDays(visibleDate: Date) {
  const year = visibleDate.getFullYear();
  const month = visibleDate.getMonth();
  const firstDay = new Date(year, month, 1, 12);
  const mondayOffset = (firstDay.getDay() + 6) % 7;
  const calendarStart = new Date(year, month, 1 - mondayOffset, 12);

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(calendarStart);
    date.setDate(calendarStart.getDate() + index);
    return date;
  });
}

export function AgendaSidePanel({ weekDates, tours, tourAppointments, onSelectDate }: AgendaSidePanelProps) {
  return (
    <aside className="grid items-start gap-3 sm:grid-cols-2 2xl:sticky 2xl:top-[calc(var(--content-top)+0.5rem)] 2xl:grid-cols-1" aria-label="Informations complémentaires de l’agenda">
      <MiniCalendar weekDates={weekDates} onSelectDate={onSelectDate} />
      <NextAppointment />
      <TodayTour tours={tours} tourAppointments={tourAppointments} />
    </aside>
  );
}

function MiniCalendar({ weekDates, onSelectDate }: { weekDates: Date[]; onSelectDate: (date: Date) => void }) {
  const referenceWeekDate = weekDates[3];
  const referenceYear = referenceWeekDate.getFullYear();
  const referenceMonth = referenceWeekDate.getMonth();
  const [monthOffset, setMonthOffset] = useState(0);
  // Synchronisation dans les deux sens : quand le planning principal change
  // de semaine (navigation, "Aujourd'hui"), le mini calendrier doit suivre
  // sans qu'il faille cliquer dessus — on annule alors tout parcours
  // indépendant du mois fait via ses propres flèches. Ajustement pendant le
  // rendu plutôt que dans un effet (évite un rendu supplémentaire) : voir
  // « Adjusting state when a prop changes » dans la doc React.
  const [prevReference, setPrevReference] = useState({ referenceYear, referenceMonth });
  if (prevReference.referenceYear !== referenceYear || prevReference.referenceMonth !== referenceMonth) {
    setPrevReference({ referenceYear, referenceMonth });
    setMonthOffset(0);
  }

  const visibleDate = useMemo(
    () => new Date(referenceYear, referenceMonth + monthOffset, 1, 12),
    [referenceYear, referenceMonth, monthOffset],
  );
  const days = getCalendarDays(visibleDate);
  const title = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(visibleDate);

  return (
    <section aria-label="Calendrier" className={tileClass}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate pl-1.5 text-base font-semibold text-animeo-dark first-letter:uppercase">{title}</h2>
        <div className="flex shrink-0 items-center">
          <IconButton label="Mois précédent" onClick={() => setMonthOffset((current) => current - 1)} tooltipAlign="end" className="border-0 bg-transparent">
            <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          </IconButton>
          <IconButton label="Mois suivant" onClick={() => setMonthOffset((current) => current + 1)} tooltipAlign="end" className="border-0 bg-transparent">
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </IconButton>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center">
        {weekDayLabels.map((label, index) => (
          <span key={`${label}-${index}`} className="pb-1 text-[11px] font-medium text-animeo-muted">{label}</span>
        ))}
        {days.map((date) => {
          const inVisibleMonth = date.getMonth() === visibleDate.getMonth();
          const inSelectedWeek = date >= weekDates[0] && date <= weekDates[6];
          const isToday = sameDay(date, new Date());

          return (
            <button
              key={date.toISOString()}
              type="button"
              onClick={() => onSelectDate(date)}
              aria-label={new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date)}
              // Les jours du mois voisin sont atténués exprès : le contrôle de
              // contraste les reconnaît à cet attribut (accessibility-dashboard).
              data-outside-month={inVisibleMonth ? undefined : ""}
              className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full text-[13px] font-medium tabular-nums transition sm:h-8 sm:w-8 hover:bg-animeo hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark ${
                isToday
                  ? "bg-animeo font-semibold text-white"
                  : inSelectedWeek
                    ? "bg-animeo-soft text-animeo-dark"
                    : inVisibleMonth
                      ? "text-animeo-dark"
                      : "text-animeo-subtle"
              }`}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
    </section>
  );
}

const nextDayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/** « Aujourd'hui », « Demain » ou « mardi 9 décembre ». */
function nextDayLabel(id: string, todayId: string): string {
  const date = new Date(`${id}T12:00:00`);
  const tomorrow = new Date(`${todayId}T12:00:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (id === todayId) return "Aujourd’hui";
  if (id === dateId(tomorrow)) return "Demain";
  const label = nextDayFormat.format(date);
  return label.charAt(0).toLocaleUpperCase("fr-FR") + label.slice(1);
}

/**
 * Le prochain rendez-vous confirmé, date comprise (audit du 2026-12-07,
 * A19) : il donnait l'heure sans le jour, et comptait aussi une demande
 * encore en attente.
 */
export function NextAppointment() {
  const { appointments, openManager } = useAppointments();
  const now = new Date();
  const todayId = dateId(referenceDate());
  const nowTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const appointment = appointments
    .filter((item) => item.status === "confirmed" && (item.date > todayId || (item.date === todayId && item.start >= nowTime)))
    .sort((first, second) => `${first.date} ${first.start}`.localeCompare(`${second.date} ${second.start}`))[0];

  const serviceLook = useServiceLook();

  // Rien à venir : pas de bloc vide.
  if (!appointment) return null;

  return (
    <section aria-label="Prochain rendez-vous" className={tileClass}>
      <p className="text-xs font-medium text-animeo-muted">Prochain rendez-vous</p>
      <p className="mt-1 text-base font-semibold tabular-nums text-animeo-dark">{nextDayLabel(appointment.date, todayId)} à {appointment.start}</p>
      <div style={serviceLook(appointment.serviceName)} className={`mt-3 rounded-lg px-3 py-2.5 text-white ${appointment.mode === "cabinet" ? "bg-place-cabinet-solid" : "bg-place-home-solid"}`}>
        <p className="truncate text-sm font-semibold">{appointment.animalName}</p>
        <p className="truncate text-xs">{appointment.clientName} · {appointment.serviceName}</p>
        <p className="mt-1 flex items-center gap-1.5 text-xs font-medium">
          {appointment.mode === "cabinet" ? <Building2 aria-hidden="true" className="h-3.5 w-3.5" /> : <House aria-hidden="true" className="h-3.5 w-3.5" />}
          {appointment.mode === "cabinet" ? "Cabinet" : "Domicile"} · {appointment.duration} min
        </p>
      </div>
      <Button type="button" variant="secondary" className="mt-3 w-full" onClick={() => openManager(appointment.id)}>Voir la fiche</Button>
    </section>
  );
}

function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function TodayTour({ tours, tourAppointments }: { tours: Tour[]; tourAppointments: Record<string, TourAppointment[]> }) {
  const today = referenceDate();
  const todayId = dateId(today);
  const weekday = weekdayLabelFor(today);
  const todaysTours = tours
    .filter((tour) => tour.status === "Active" && tourRunsOnDate(tour, todayId, weekday))
    .sort((first, second) => first.startTime.localeCompare(second.startTime));

  // Aucune intervention aujourd'hui : pas de bloc vide.
  if (todaysTours.length === 0) return null;

  if (todaysTours.length > 1) {
    return (
      <section aria-label="Intervention du jour" className={tileClass}>
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-place-sector-text">Interventions du jour</p>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-place-sector-soft text-place-sector-text">
            <Icon name="tournees" className="h-5 w-5" />
          </div>
        </div>
        <ul className="mt-3 flex flex-col gap-2.5">
          {todaysTours.map((tour) => (
            <li key={tour.id} className="rounded-lg bg-animeo-bg px-3 py-2.5">
              <p className="font-semibold text-animeo-dark">{tour.name}</p>
              <p className="text-xs font-medium text-animeo-muted">{tour.startTime} à {tour.endTime} · {tour.appointmentCount} rendez-vous</p>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const tour = todaysTours[0];
  const stops = tourAppointments[tour.id] ?? [];
  const nowMinutes = today.getHours() * 60 + today.getMinutes();
  const doneCount = stops.filter((stop) => timeToMinutes(stop.time) <= nowMinutes).length;
  const total = stops.length || tour.appointmentCount;
  const progress = total > 0 ? Math.min(1, doneCount / total) : 0;

  return (
    <section aria-label="Intervention du jour" className={tileClass}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-place-sector-text">Intervention du jour</p>
          <h2 className="mt-1 text-base font-semibold text-animeo-dark">{tour.name}</h2>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-place-sector-soft text-place-sector-text">
          <Icon name="tournees" className="h-5 w-5" />
        </div>
      </div>
      <p className="mt-1 text-sm text-animeo-muted">{tour.startTime} à {tour.endTime} · {tour.appointmentCount} rendez-vous</p>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-place-sector-soft">
        <div className="h-full rounded-full bg-place-sector" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="mt-2 flex justify-between text-xs font-medium text-animeo-muted">
        <span>{doneCount} terminé{doneCount > 1 ? "s" : ""}</span>
        <span>{Math.max(0, total - doneCount)} à venir</span>
      </div>
    </section>
  );
}
