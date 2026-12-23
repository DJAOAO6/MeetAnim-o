"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle, Loader2 } from "lucide-react";
import { ModalSection } from "@/components/ui/modal";
import { getOccupiedSlotsAction, type OccupiedSlots } from "@/lib/appointments-actions";
import { getDayAvailability } from "@/lib/availability";
import {
  conflictsWith,
  generateCandidateStarts,
  isSlotFree,
  minutesToTime,
  parseDateIdToLocalNoon,
  timeToMinutes,
  toLocalDateId,
  type OccupiedInterval,
} from "@/lib/booking-validation";
import type { AvailabilitySettings } from "@/data/settings";
import { DateInput, TimeInput } from "@/components/ui/date-time-input";
import { capitalizeFirst } from "@/lib/format";
import { appointmentPartId } from "@/lib/appointment-draft-missing";

/** Heures libres montrées d'emblée ; les suivantes derrière « Autres heures ». */
const VISIBLE_STARTS = 8;
const FETCH_DEBOUNCE_MS = 250;

const weekdayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const weekFormatter = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });

type WeekState =
  | { state: "loading"; key: string }
  | { state: "ready"; key: string; slots: OccupiedSlots }
  | { state: "failed"; key: string };

/**
 * « Quand » du rendez-vous : le jour d'un geste dans la semaine, puis une
 * heure parmi celles qui sont vraiment libres (horaires d'ouverture, moins
 * les rendez-vous, blocages et temps de trajet). Les champs Date et Heure
 * restent là, au bout de chaque rangée, pour tout autre choix.
 *
 * Une seule lecture des créneaux occupés par semaine affichée : changer
 * d'heure ou de durée ne relance rien, le témoin de disponibilité se calcule
 * sur place (même règle que le serveur, qui garde le dernier mot).
 */
/**
 * « Déplacer » (demande de Loïc, 2026-12-08) : ouvre la fenêtre du rendez-vous
 * puis amène le choix du jour à l'écran, focus sur le jour retenu. La fenêtre
 * s'ouvre au rendu suivant : on l'attend quelques images, sans plus.
 */
export function focusMoveTarget(attempts = 20) {
  const target = document.querySelector<HTMLElement>("[role='dialog'] [data-move-target]");
  if (!target) {
    if (attempts > 0) requestAnimationFrame(() => focusMoveTarget(attempts - 1));
    return;
  }
  target.scrollIntoView({ block: "center", behavior: "smooth" });
  const day = target instanceof HTMLInputElement ? target : target.querySelector<HTMLElement>("button[aria-pressed='true']") ?? target.querySelector<HTMLElement>("button");
  day?.focus({ preventScroll: true });
}

export function AppointmentWhenSection({ date, start, duration, mode, availability, original, autoPick = false, onUpdate }: {
  date: string;
  start: string;
  /** Durée totale (une visite enchaîne plusieurs rendez-vous). */
  duration: number;
  mode: "cabinet" | "home";
  availability?: AvailabilitySettings;
  /** Rendez-vous modifié : il ne peut pas se gêner lui-même. */
  original?: { date: string; start: string; duration: number };
  /** Choisir d'office la première heure libre tant qu'aucune n'a été choisie à la main. */
  autoPick?: boolean;
  onUpdate: (change: { date?: string; start?: string }) => void;
}) {
  // Heure choisie à la main (clic ou saisie) : on n'y touche plus. Avant,
  // l'heure par défaut (9 h) pouvait tomber sur un rendez-vous et afficher
  // un conflit en rouge avant même qu'on ait rien choisi.
  const [picked, setPicked] = useState(!autoPick);
  // Lu par l'effet plus bas : une saisie arrivée juste avant qu'il ne tourne
  // ne doit pas être remplacée par la première heure libre.
  const pickedRef = useRef(!autoPick);
  function markPicked() { pickedRef.current = true; setPicked(true); }
  const days = useMemo(() => weekAround(date), [date]);
  const weekKey = days.length ? `${days[0]}|${days[days.length - 1]}` : "";
  const [week, setWeek] = useState<WeekState | null>(null);
  const [showAll, setShowAll] = useState(false);

  // La semaine interrogée, comparée pendant le rendu : changer de semaine
  // doit afficher « vérification… » tout de suite.
  if (weekKey && week?.key !== weekKey) setWeek({ state: "loading", key: weekKey });

  useEffect(() => {
    if (!weekKey) return;
    const [from, to] = weekKey.split("|");
    let cancelled = false;
    const timeout = setTimeout(() => {
      getOccupiedSlotsAction(null, from, to)
        .then((slots) => { if (!cancelled) setWeek({ state: "ready", key: weekKey, slots }); })
        // Limite de débit ou réseau : on ne prétend pas que c'est libre.
        .catch(() => { if (!cancelled) setWeek({ state: "failed", key: weekKey }); });
    }, FETCH_DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(timeout); };
  }, [weekKey]);

  const occupied = useMemo<OccupiedInterval[]>(() => {
    if (week?.state !== "ready") return [];
    const sameDay = week.slots.byDate[date] ?? [];
    if (!original || original.date !== date) return sameDay;
    // Le rendez-vous modifié figure dans les créneaux occupés : on le retire une fois.
    const index = sameDay.findIndex((slot) => slot.start === original.start && slot.duration === original.duration);
    return index === -1 ? sameDay : sameDay.filter((_, position) => position !== index);
  }, [week, date, original]);

  const freeStarts = useMemo(() => {
    if (!availability || week?.state !== "ready" || !date) return [];
    const day = getDayAvailability(parseDateIdToLocalNoon(date), availability);
    const candidates = generateCandidateStarts(day.intervals, mode, duration, availability.slotInterval, availability.breakAfterAppointment);
    const now = new Date();
    const nowMinutes = date === toLocalDateId(now) ? now.getHours() * 60 + now.getMinutes() : -1;
    return candidates.filter((candidate) => {
      const minutes = timeToMinutes(candidate);
      return minutes > nowMinutes && isSlotFree({ start: minutes, duration, mode }, occupied, week.slots.buffers);
    });
  }, [availability, week, date, mode, duration, occupied]);

  const visibleStarts = showAll ? freeStarts : freeStarts.slice(0, VISIBLE_STARTS);
  const hiddenCount = freeStarts.length - visibleStarts.length;
  const customStart = Boolean(start) && !visibleStarts.includes(start);

  // Première heure libre du jour, tant que rien n'a été choisi à la main
  // (et de nouveau à chaque changement de jour ou de durée).
  const firstFree = freeStarts[0];
  useEffect(() => {
    if (picked || pickedRef.current || !firstFree || firstFree === start) return;
    onUpdate({ start: firstFree });
  }, [picked, firstFree, start, onUpdate]);

  // Plus une heure libre aujourd'hui : l'heure proposée (9 h) peut être passée.
  // Le quart d'heure à venir, sans changer le jour choisi.
  const noneLeft = week?.state === "ready" && Boolean(availability) && freeStarts.length === 0;
  useEffect(() => {
    if (picked || pickedRef.current || !noneLeft) return;
    const now = new Date();
    const minutes = now.getHours() * 60 + now.getMinutes();
    const next = Math.ceil((minutes + 1) / 15) * 15;
    if (date !== toLocalDateId(now) || !start || timeToMinutes(start) > minutes || next >= 24 * 60) return;
    onUpdate({ start: minutesToTime(next) });
  }, [picked, noneLeft, date, start, onUpdate]);

  const conflicts = week?.state === "ready" && start && duration
    ? occupied.filter((slot) => conflictsWith({ start: timeToMinutes(start), duration, mode }, { start: timeToMinutes(slot.start), duration: slot.duration, mode: slot.mode }, week.slots.buffers))
    : [];

  return (
    <ModalSection id={appointmentPartId("start")} title="Quand" action={days.length ? <span className="text-sm text-animeo-muted">Semaine du {weekFormatter.format(parseDateIdToLocalNoon(days[0]))}</span> : null}>
      <div role="group" aria-label="Jours de la semaine" data-move-target className="grid grid-cols-4 gap-2 sm:grid-cols-[repeat(6,minmax(0,1fr))_minmax(10rem,1.6fr)]">
        {days.map((dayId) => {
          const selected = dayId === date;
          const closed = availability ? isClosed(dayId, availability, mode) : false;
          const day = parseDateIdToLocalNoon(dayId);
          return (
            <button
              key={dayId}
              type="button"
              aria-pressed={selected}
              aria-label={`${new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(day)}${closed ? ", fermé" : ""}`}
              onClick={() => { setShowAll(false); onUpdate({ date: dayId }); }}
              className={`flex min-h-14 flex-col items-center justify-center rounded-lg border transition ${
                selected ? "border-animeo bg-animeo-soft ring-1 ring-animeo" : closed ? "border-dashed border-animeo-border bg-animeo-bg" : "border-animeo-border bg-animeo-surface hover:border-animeo-border-strong"
              }`}
            >
              <span className={`text-xs ${selected ? "text-animeo" : "text-animeo-muted"}`}>{capitalizeFirst(weekdayFormatter.format(day).replace(".", ""))}</span>
              <span className={`text-base font-semibold tabular-nums ${closed && !selected ? "text-animeo-muted" : "text-animeo-dark"}`}>{day.getDate()}</span>
            </button>
          );
        })}
        <label className="relative col-span-2 flex min-h-14 flex-col items-center justify-center rounded-lg border border-animeo-border bg-animeo-surface px-2 focus-within:border-animeo sm:col-span-1">
          <span className="text-xs text-animeo-muted">Autre date</span>
          <DateInput
            aria-label="Date"
            value={date}
            onChange={(event) => { if (event.target.value) { setShowAll(false); onUpdate({ date: event.target.value }); } }}
            className="w-full min-w-0 bg-transparent text-center text-sm font-medium text-animeo-dark outline-none"
            required
          />
        </label>
      </div>

      <p className="mb-2 mt-4 text-sm text-animeo-muted">
        {week?.state === "ready" && availability
          ? freeStarts.length > 0 ? `Heures libres pour ${formatMinutes(duration)}, ${mode === "cabinet" ? "au cabinet" : "à domicile"}` : "Aucune heure libre ce jour-là : choisissez une autre heure ou un autre jour."
          : "Heure"}
      </p>
      <div role="group" aria-label="Créneaux libres" className="flex flex-wrap gap-2">
        {visibleStarts.map((time) => {
          const selected = time === start;
          return (
            <button
              key={time}
              type="button"
              aria-pressed={selected}
              onClick={() => { markPicked(); onUpdate({ start: time }); }}
              className={`min-h-11 min-w-[4.75rem] rounded-md px-3 text-sm tabular-nums transition ${selected ? "bg-animeo font-semibold text-white" : "border border-animeo-border bg-animeo-surface font-medium text-animeo-dark hover:border-animeo-border-strong"}`}
            >
              {time}
            </button>
          );
        })}
        {hiddenCount > 0 ? (
          <button type="button" onClick={() => setShowAll(true)} className="min-h-11 rounded-md px-3 text-sm font-medium text-animeo hover:bg-animeo-soft">
            Autres heures ({hiddenCount})
          </button>
        ) : null}
        <label className={`flex min-h-11 items-center gap-2 rounded-md border px-3 focus-within:border-animeo ${customStart ? "border-animeo bg-animeo-soft" : "border-dashed border-animeo-border-strong bg-animeo-surface"}`}>
          <span className="text-sm text-animeo-muted">Autre heure</span>
          <TimeInput
            aria-label="Heure"
            value={start}
            // Retaper l'heure déjà proposée ne déclenche pas onChange : c'est
            // pourtant un choix, à ne plus remplacer.
            onInput={markPicked}
            onKeyDown={(event) => { if (/^\d$/.test(event.key)) markPicked(); }}
            onChange={(event) => { markPicked(); onUpdate({ start: event.target.value }); }}
            className="bg-transparent text-sm font-medium tabular-nums text-animeo-dark outline-none"
            required
          />
        </label>
      </div>

      <div className="mt-3">
        <SlotStatus week={week} start={start} duration={duration} conflicts={picked ? conflicts : []} hasFree={freeStarts.length > 0} picked={picked} />
      </div>
    </ModalSection>
  );
}

/**
 * Témoin du créneau choisi. Une aide, pas une autorisation : le serveur
 * refuse toujours un créneau pris entre-temps.
 */
function SlotStatus({ week, start, duration, conflicts, hasFree, picked }: { week: WeekState | null; start: string; duration: number; conflicts: OccupiedInterval[]; hasFree: boolean; picked: boolean }) {
  if (!start || !duration || !week) return null;
  // Rien choisi et aucune heure libre ce jour-là : la phrase au-dessus des
  // heures le dit déjà, pas d'alerte de plus.
  if (!picked && week.state === "ready" && !hasFree) return null;
  if (week.state === "loading") {
    return (
      <p className="flex items-center gap-2 text-sm text-animeo-muted">
        <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
        Vérification du créneau…
      </p>
    );
  }
  if (week.state === "failed") {
    return (
      <p className="flex items-center gap-2 text-sm text-animeo-muted">
        <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
        Disponibilité non vérifiable pour le moment — elle sera contrôlée à l’enregistrement.
      </p>
    );
  }
  if (conflicts.length === 0) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm font-medium text-animeo-positive">
        <CheckCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
        Créneau disponible
      </p>
    );
  }
  return (
    <div role="status" className="rounded-lg bg-animeo-warning-soft px-3.5 py-2.5 text-sm font-medium text-animeo-warning">
      <p className="flex items-center gap-2">
        <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
        Conflit avec un rendez-vous existant
      </p>
      <ul className="mt-1 space-y-0.5 pl-6 text-xs">
        {conflicts.map((slot) => (
          <li key={`${slot.start}-${slot.duration}`}>
            Déjà occupé de {slot.start} à {minutesToTime(timeToMinutes(slot.start) + slot.duration)}.
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Lundi à samedi de la semaine du jour choisi ; un dimanche choisi fait glisser la rangée d'un jour. */
function weekAround(dateId: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateId)) return [];
  const day = parseDateIdToLocalNoon(dateId);
  const fromMonday = (day.getDay() + 6) % 7;
  const first = new Date(day);
  first.setDate(day.getDate() - Math.min(fromMonday, 5));
  return Array.from({ length: 6 }, (_, index) => {
    const next = new Date(first);
    next.setDate(first.getDate() + index);
    return toLocalDateId(next);
  });
}

function isClosed(dateId: string, availability: AvailabilitySettings, mode: "cabinet" | "home"): boolean {
  const day = getDayAvailability(parseDateIdToLocalNoon(dateId), availability);
  return !day.open || day.intervals[mode].length === 0;
}

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest}`;
}
