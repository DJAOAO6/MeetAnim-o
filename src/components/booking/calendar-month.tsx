"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { addMonths, formatBookingDateLabels, getMonthGridDays, parseDateIdToLocalNoon, toLocalDateId } from "@/lib/booking-validation";
import { IconButton } from "@/components/ui/icon-button";
import { ChevronLeft, ChevronRight } from "lucide-react";

export type CalendarDayStatus = "available" | "full" | "closed" | "outside-window";

type CalendarMonthProps = {
  monthId: string;
  onMonthChange: (monthId: string) => void;
  minMonthId: string;
  maxMonthId: string;
  selectedDateId: string | null;
  onSelectDate: (dateId: string) => void;
  statusFor: (dateId: string) => CalendarDayStatus;
  /**
   * Jours où le professionnel passe déjà dans le secteur du visiteur.
   * Facultatif : sans secteur connu — ou sans tournée — le calendrier reste
   * strictement celui d'avant, sans repère supplémentaire.
   */
  isTourDay?: (dateId: string) => boolean;
};

const weekdayHeaders = ["LUN", "MAR", "MER", "JEU", "VEN", "SAM", "DIM"];

function capitalizeFrench(value: string): string {
  return value.charAt(0).toLocaleUpperCase("fr-FR") + value.slice(1);
}

function monthLabelFor(monthId: string): string {
  return capitalizeFrench(new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(parseDateIdToLocalNoon(`${monthId}-01`)));
}

/** Découpe la liste des jours (avec ses cellules vides de tête) en semaines de 7, pour le rendu ligne par ligne (role="row"). */
function chunkIntoWeeks(leadingBlanks: number, dateIds: string[]): (string | null)[][] {
  const cells: (string | null)[] = [...Array.from({ length: leadingBlanks }, () => null), ...dateIds];
  const weeks: (string | null)[][] = [];
  for (let index = 0; index < cells.length; index += 7) {
    const week = cells.slice(index, index + 7);
    while (week.length < 7) week.push(null);
    weeks.push(week);
  }
  return weeks;
}

/**
 * Calendrier mensuel accessible (pattern grille ARIA APG) : role="grid",
 * roving tabindex, navigation flèches/Home/End/PageUp/PageDown — voir
 * PROMPT-CALENDRIER.md §A2/§A4. Les cellules non sélectionnables
 * (aria-disabled) restent focusables au clavier pour rester explorables
 * (jamais `disabled`, qui les retirerait entièrement de la navigation).
 */
export function CalendarMonth({ monthId, onMonthChange, minMonthId, maxMonthId, selectedDateId, onSelectDate, statusFor, isTourDay }: CalendarMonthProps) {
  const { leadingBlanks, dateIds } = getMonthGridDays(monthId);
  const [focusedDateId, setFocusedDateId] = useState(() => selectedDateId ?? dateIds[0]);
  // Tant que la personne n'a pas parcouru le calendrier au clavier, la Tabulation
  // entre sur le jour choisi, sinon sur le premier jour réservable du mois, et
  // plus sur le 1er du mois, souvent passé et grisé.
  const [explored, setExplored] = useState(false);
  const firstAvailable = dateIds.find((dateId) => statusFor(dateId) === "available");
  const tabStopId = explored ? focusedDateId : (selectedDateId ?? firstAvailable ?? focusedDateId);
  const [announcement, setAnnouncement] = useState("");
  const cellRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const shouldFocusAfterNav = useRef(false);

  // Un changement de mois déclenché depuis l'extérieur (boutons précédent/
  // suivant, ou un saut clavier qui a déjà fixé focusedDateId lui-même) doit
  // garder focusedDateId cohérent avec le mois affiché, sans forcer le focus
  // DOM à chaque fois (seule la navigation clavier explicite le fait, via
  // shouldFocusAfterNav — un clic souris sur les boutons de mois ne doit pas
  // voler le focus au bouton qui vient d'être cliqué).
  useEffect(() => {
    if (!focusedDateId.startsWith(monthId)) {
      const day = Number(focusedDateId.slice(-2));
      const { dateIds: monthDays } = getMonthGridDays(monthId);
      const nextFocused = monthDays[Math.min(day, monthDays.length) - 1] ?? monthDays[0];
      // queueMicrotask : évite d'appeler setState de façon synchrone au corps
      // de l'effet (même convention que schedule-step.tsx et
      // src/components/clients/client-profile.tsx).
      queueMicrotask(() => setFocusedDateId(nextFocused));
    }
  }, [monthId, focusedDateId]);

  useEffect(() => {
    if (shouldFocusAfterNav.current) {
      shouldFocusAfterNav.current = false;
      cellRefs.current.get(focusedDateId)?.focus();
    }
  }, [focusedDateId]);

  function canGoTo(delta: number): boolean {
    const target = addMonths(monthId, delta);
    return target >= minMonthId && target <= maxMonthId;
  }

  function goToMonth(delta: number, focusDay?: number) {
    const target = addMonths(monthId, delta);
    if (target < minMonthId || target > maxMonthId) return;
    if (focusDay !== undefined) {
      const { dateIds: targetDays } = getMonthGridDays(target);
      setFocusedDateId(targetDays[Math.min(focusDay, targetDays.length) - 1]);
      setExplored(true);
      shouldFocusAfterNav.current = true;
    } else {
      // Mois changé à la souris : la Tabulation entre de nouveau sur le premier jour réservable.
      setExplored(false);
    }
    onMonthChange(target);
    setAnnouncement(`${monthLabelFor(target)} affiché`);
  }

  function moveFocus(deltaDays: number) {
    const current = parseDateIdToLocalNoon(focusedDateId);
    current.setDate(current.getDate() + deltaDays);
    const nextId = toLocalDateId(current);
    const nextMonthId = nextId.slice(0, 7);
    if (nextMonthId < minMonthId || nextMonthId > maxMonthId) return;
    setFocusedDateId(nextId);
    setExplored(true);
    shouldFocusAfterNav.current = true;
    if (nextMonthId !== monthId) onMonthChange(nextMonthId);
  }

  function selectDate(dateId: string) {
    onSelectDate(dateId);
    setFocusedDateId(dateId);
    setAnnouncement(`${formatBookingDateLabels(dateId).fullLabel} sélectionné`);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, dateId: string) {
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        moveFocus(-1);
        break;
      case "ArrowRight":
        event.preventDefault();
        moveFocus(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        moveFocus(-7);
        break;
      case "ArrowDown":
        event.preventDefault();
        moveFocus(7);
        break;
      case "Home": {
        event.preventDefault();
        const weekday = (parseDateIdToLocalNoon(dateId).getDay() + 6) % 7;
        moveFocus(-weekday);
        break;
      }
      case "End": {
        event.preventDefault();
        const weekday = (parseDateIdToLocalNoon(dateId).getDay() + 6) % 7;
        moveFocus(6 - weekday);
        break;
      }
      case "PageUp":
        event.preventDefault();
        goToMonth(-1, Number(dateId.slice(-2)));
        break;
      case "PageDown":
        event.preventDefault();
        goToMonth(1, Number(dateId.slice(-2)));
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (statusFor(dateId) === "available") selectDate(dateId);
        break;
    }
  }

  const monthLabel = monthLabelFor(monthId);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <IconButton label="Mois précédent" onClick={() => goToMonth(-1)} disabled={!canGoTo(-1)} tooltipSide="bottom" tooltipAlign="start" className="touch-manipulation">
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </IconButton>
        <p className="text-sm font-semibold capitalize text-animeo-dark">{monthLabel}</p>
        <IconButton label="Mois suivant" onClick={() => goToMonth(1)} disabled={!canGoTo(1)} tooltipSide="bottom" tooltipAlign="end" className="touch-manipulation">
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </IconButton>
      </div>

      <div role="grid" aria-label={`Calendrier, ${monthLabel}`}>
        {/* aria-hidden : chaque cellule porte déjà son nom accessible complet
            ("Jeudi 5 novembre 2026"), ces abréviations visuelles seraient une
            annonce redondante pour un lecteur d'écran. */}
        <div aria-hidden="true" className="mb-1 grid grid-cols-7 gap-0.5 sm:gap-1">
          {weekdayHeaders.map((label) => (
            <span key={label} className="block text-center text-xs font-medium text-animeo-muted">
              {label}
            </span>
          ))}
        </div>
        {chunkIntoWeeks(leadingBlanks, dateIds).map((week, weekIndex) => (
          <div role="row" key={weekIndex} className="grid grid-cols-7 gap-0.5 sm:gap-1">
            {week.map((dateId, dayIndex) => {
              if (!dateId) return <div key={dayIndex} role="presentation" />;
              const status = statusFor(dateId);
              const isSelected = dateId === selectedDateId;
              const isSelectable = status === "available";
              const { fullLabel } = formatBookingDateLabels(dateId);
              const dayNumber = Number(dateId.slice(-2));
              // Un jour complet n'est pas réservable : le signaler comme jour
              // de passage ne ferait que désigner une porte fermée.
              const tourDay = isSelectable && Boolean(isTourDay?.(dateId));
              const accessibleName = status === "full"
                ? `${fullLabel}, complet`
                : tourDay ? `${fullLabel}, passage prévu dans votre secteur` : fullLabel;

              return (
                <button
                  key={dateId}
                  ref={(node) => {
                    if (node) cellRefs.current.set(dateId, node);
                    else cellRefs.current.delete(dateId);
                  }}
                  type="button"
                  role="gridcell"
                  tabIndex={dateId === tabStopId ? 0 : -1}
                  aria-selected={isSelected}
                  aria-disabled={!isSelectable}
                  aria-label={accessibleName}
                  data-date={dateId}
                  onFocus={() => { setFocusedDateId(dateId); setExplored(true); }}
                  onKeyDown={(event) => handleKeyDown(event, dateId)}
                  onClick={() => { if (isSelectable) selectDate(dateId); }}
                  className={`touch-manipulation flex min-h-11 flex-col items-center justify-center rounded-lg border px-1 py-1 text-center outline-none transition focus-visible:ring-2 focus-visible:ring-animeo-dark focus-visible:ring-offset-2 sm:min-h-12 ${
                    isSelected
                      ? "border-animeo bg-animeo text-white"
                      : tourDay
                        ? "cursor-pointer border-animeo-positive bg-animeo-positive-soft hover:border-animeo-positive"
                        : isSelectable
                          ? "cursor-pointer border-animeo-border bg-white hover:border-animeo"
                          : "cursor-not-allowed border-transparent bg-transparent text-animeo-muted opacity-50"
                  }`}
                >
                  <span aria-hidden="true" className={`text-sm font-semibold tabular-nums ${isSelected ? "text-white" : isSelectable ? "text-animeo-dark" : status === "full" ? "line-through" : ""}`}>{dayNumber}</span>
                  {/* Le mois est déjà en tête du calendrier : la cellule ne
                      redit que ce qui la distingue, un jour complet. */}
                  {status === "full" ? <span aria-hidden="true" className="text-[10px] leading-none">Complet</span> : null}
                  {/* Le repère ne tient pas qu'à la couleur : un point le dit
                      aussi, y compris pour qui ne distingue pas les teintes. */}
                  {tourDay ? (
                    <span aria-hidden="true" className={`mt-0.5 block h-1.5 w-1.5 rounded-full ${isSelected ? "bg-white" : "bg-animeo-positive"}`} />
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p role="status" aria-live="polite" className="sr-only">{announcement}</p>
    </div>
  );
}
