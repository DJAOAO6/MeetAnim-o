"use client";

import { moveConfirmCopy } from "@/components/appointments/appointment-labels";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AgendaEventPopover } from "@/components/agenda/agenda-event-popover";
import { SlotSelectionLayer } from "@/components/agenda/slot-selection-layer";
import { selectionFromClick, toMinutes as slotToMinutes, type SelectionBounds, type SlotSelection } from "@/lib/agenda-selection";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useConfirm } from "@/components/ui/confirm-provider";
import { Card } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { SpeciesGlyph } from "@/components/ui/species-avatar";
import { ArrowLeftRight, Ban, Building2, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock, Home, MapPin, PawPrint, X } from "lucide-react";
import { computeClosedRanges, getDayAvailability, isOpenAt } from "@/lib/availability";
import { chainVisitStarts, conflictsWith } from "@/lib/booking-validation";
import { ChoiceModal } from "@/components/appointments/visit-dialogs";
import { checkGeographicWarningAction } from "@/lib/appointments-actions";
import { computeEventColumns } from "@/lib/event-layout";
import { formatGeoWarningMessage } from "@/lib/tour-estimate";
import { notify } from "@/lib/notify";
import type { AvailabilitySettings } from "@/data/settings";
import { DEFAULT_AGENDA_DISPLAY, eventGeometry, eventsOutsideRange, pixelsPerMinute, rowHeightFor, type AgendaDisplay } from "@/lib/agenda-display";
import { deNom } from "@/lib/format";
import { useHandheld } from "@/components/ui/use-handheld";
import { usePeriodSwipe } from "@/components/agenda/use-period-swipe";
import { appointmentLabels } from "@/components/appointments/appointment-labels";

type EventKind = "cabinet" | "domicile" | "pending" | "unavailable" | "tournee";

export type CalendarEvent = {
  id: string;
  appointmentId?: string;
  tourId?: string;
  blockedSlotId?: string;
  day: number;
  start: string;
  duration: number;
  kind: EventKind;
  /** Rendez-vous à domicile pris pendant une intervention de secteur. */
  sector?: boolean;
  animal?: string;
  /** Espèce de l'animal : sa silhouette et son nom sur la carte (lot 2, demande de Loïc). */
  species?: string;
  client?: string;
  location?: string;
  /** Ville du domicile : la carte du téléphone la montre à la place de l'adresse entière. */
  city?: string;
  title?: string;
  /** Visite multi-animaux (chantier C6) : « 1/2 », « 2/2 ». */
  visit?: { index: number; count: number };
  /** Horaire proposé par une demande à plusieurs horaires (chantier C8) : bloc provisoire. */
  option?: { rank: number; count: number };
};

type WeekPlannerProps = {
  dates: Date[];
  availability: AvailabilitySettings;
  onPendingAction: (action: string, event: CalendarEvent) => void;
  onSelectTour: (tourId: string, anchorRect: DOMRect) => void;
  onSelectBlockedSlot: (blockedSlotId: string, anchorRect: DOMRect) => void;
  /**
   * Créneau libre choisi dans la grille : la suite (menu d'actions, création,
   * blocage) est décidée par AgendaView, qui détient déjà les actions et les
   * modales. Le planner ne fait que dire ce qui a été sélectionné.
   */
  onSelectSlot?: (selection: SlotSelection, date: Date, anchorRect: DOMRect, closed: boolean, pointerType: string, bounds: SelectionBounds) => void;
  /** Un clic ailleurs, ou sur une zone non sélectionnable, efface la sélection. */
  onClearSlot?: () => void;
  /** Sélection à mettre en évidence, renvoyée par AgendaView. */
  activeSlot?: SlotSelection | null;
  appointmentEvents?: CalendarEvent[];
  tourEvents?: CalendarEvent[];
  blockedEvents?: CalendarEvent[];
  /** Affichage choisi par le compte : intervalle, densité, heures visibles, zones fermées. */
  display?: AgendaDisplay;
  /** Vue Jour : passer au jour d'avant ou d'après depuis l'en-tête (téléphone). */
  onShiftDay?: (delta: number) => void;
  /** Glissement du doigt : période suivante ou précédente. */
  onSwipePeriod?: (delta: 1 | -1) => void;
  /**
   * Rendez-vous à entourer (« Voir sur l'agenda » depuis les demandes, lot 2,
   * ou depuis Gestion des rendez-vous, chantier 8). Un identifiant de carte
   * (`<id>:option-<rang>`) n'entoure que cet horaire d'une demande à plusieurs.
   */
  highlightedAppointmentId?: string | null;
  /** La carte entourée prend le focus et `aria-current` (lien `?rdv=`). */
  focusHighlighted?: boolean;
  /** Un rendez-vous a été choisi dans la grille. */
  onSelectAppointment?: (appointmentId: string) => void;
};

const TIME_COLUMN_WIDTH = 56;
/** La colonne des heures, plus étroite sur téléphone : la semaine y tient en entier. */
const TIME_COLUMN_CLASS = "[--time-column:56px] max-sm:[--time-column:44px] handheld:[--tile-trim:2px]";
const TIME_COLUMN_VAR = "var(--time-column)";
/** Sa largeur réelle, pour convertir la position du doigt en jour. */
function timeColumnWidth(grid: HTMLElement): number {
  return Number.parseFloat(getComputedStyle(grid).getPropertyValue("--time-column")) || TIME_COLUMN_WIDTH;
}
/** Sous cette largeur de colonne, les trois boutons d'une demande ne se touchent plus : un appui ouvre la carte. */
const NARROW_DAY_COLUMN = 84;
/**
 * Largeur minimale d'une colonne de jour, sur ordinateur seulement. En deçà,
 * la grille défile latéralement dans sa carte ; l'axe des heures reste en
 * place. Sous 1280 px, les sept jours tiennent toujours à l'écran.
 */
const MIN_DAY_COLUMN_WIDTH = 92;
const SNAP_MINUTES = 15;
const DRAG_THRESHOLD_PX = 4;
// Tactile : le glissement n'est jamais armé au premier mouvement du doigt —
// un swipe destiné à faire défiler l'agenda déplaçait sinon le rendez-vous
// touché au départ, et changeait son horaire sans que rien ne le demande.
// Il faut un appui maintenu, immobile, avant que le déplacement devienne
// possible ; le défilement garde la priorité pendant tout ce délai.
const TOUCH_HOLD_MS = 500;
/** Bords de l'écran où un rendez-vous tenu au doigt fait défiler la grille, puis change de jour. */
const DRAG_SCROLL_EDGE_PX = 72;
const DRAG_SCROLL_MAX_PX = 12;
const DRAG_SIDE_EDGE_PX = 36;
/** Temps à tenir au bord avant de passer au jour voisin. */
const DRAG_SIDE_HOLD_MS = 700;
// Tolérance de tremblement pendant l'appui : au-delà, c'est un défilement.
const TOUCH_HOLD_TOLERANCE_PX = 8;

/** Plancher de lisibilité d'une carte, en pixels : en deçà, on ne voit plus rien. */
const MIN_VISIBLE_HEIGHT = 12;
/** Hauteur à partir de laquelle une demande en attente montre ses boutons. */
const PENDING_ACTIONS_MIN_HEIGHT = 72;
/**
 * Contenu d'une carte selon sa hauteur à l'écran : une ligne tronquée sous
 * TINY, l'heure et le nom jusqu'à FULL, tout le détail au-delà. Ce qui ne
 * tient pas reste lisible au survol (title) et dans le nom accessible.
 */
const TINY_EVENT_HEIGHT = 22;
const STACKED_EVENT_HEIGHT = 36;
const FULL_EVENT_HEIGHT = 48;

/**
 * Lignes de la grille, dessinées en fond plutôt qu'avec un élément par
 * créneau (même à 15 min) : une ligne claire par intervalle, une plus
 * marquée à chaque heure quand l'intervalle est plus court qu'une heure.
 */
function gridLines(rowHeight: number, slotMinutes: number, pxPerMinute: number): React.CSSProperties {
  const lines = fullGridLines(rowHeight, slotMinutes, pxPerMinute);
  // En variables : sous 1280 px, des cases d'une heure remplacent ces lignes.
  return { "--grid-lines": lines.backgroundImage, "--grid-size": lines.backgroundSize } as React.CSSProperties;
}

function fullGridLines(rowHeight: number, slotMinutes: number, pxPerMinute: number): { backgroundImage: string; backgroundSize: string } {
  const row = `linear-gradient(to bottom, transparent ${rowHeight - 1}px, var(--theme-border-soft) ${rowHeight - 1}px)`;
  if (slotMinutes >= 60) return { backgroundImage: row, backgroundSize: `100% ${rowHeight}px` };
  const hour = pxPerMinute * 60;
  return {
    backgroundImage: `linear-gradient(to bottom, transparent ${hour - 1}px, var(--theme-border) ${hour - 1}px), ${row}`,
    backgroundSize: `100% ${hour}px, 100% ${rowHeight}px`,
  };
}

/**
 * Ce qui empêche de sélectionner : tout ce qui occupe déjà la colonne —
 * rendez-vous, tournées et créneaux bloqués. Un créneau tracé par-dessus
 * l'un d'eux serait refusé par le serveur ensuite ; autant ne pas le laisser
 * tracer. Partagé par la souris (colonne) et le clavier (grille).
 */
function selectionBoundsFor(startHour: number, endHour: number, step: number, dayEvents: CalendarEvent[]): SelectionBounds {
  return {
    dayStart: startHour * 60,
    dayEnd: endHour * 60,
    step: step > 0 ? step : 15,
    busy: dayEvents.map((event) => {
      const start = slotToMinutes(event.start);
      return { start, end: start + event.duration };
    }),
  };
}

function closedAtFor(dayAvailability: ReturnType<typeof getDayAvailability>) {
  return (minutes: number) => !dayAvailability.open || !isOpenAt(dayAvailability.intervals, minutes);
}

/** Millisecondes écoulées depuis `since` (0 : horodatage courant). Appelée au relâchement d'un geste, jamais au rendu. */
function elapsedSince(since: number): number {
  return performance.now() - since;
}

const cursorDateFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/** Mode du rendez-vous : une icône et un mot, jamais la couleur seule. */
const eventModes: Record<EventKind, { icon: typeof PawPrint; label: string }> = {
  cabinet: { icon: PawPrint, label: "Au cabinet" },
  domicile: { icon: Home, label: "À domicile" },
  tournee: { icon: MapPin, label: "En secteur" },
  pending: { icon: Clock, label: "Demande en attente" },
  unavailable: { icon: Ban, label: "Indisponible" },
};

const eventStyles: Record<EventKind, string> = {
  cabinet: "border-place-cabinet bg-place-cabinet-soft text-place-cabinet-text max-xl:bg-[color-mix(in_srgb,var(--place-cabinet)_24%,var(--theme-surface))] handheld:border-l-0 handheld:bg-place-cabinet-solid handheld:text-white",
  domicile: "border-place-home bg-place-home-soft text-place-home-text max-xl:bg-[color-mix(in_srgb,var(--place-home)_24%,var(--theme-surface))] handheld:border-l-0 handheld:bg-place-home-solid handheld:text-white",
  pending: "border-dashed border-animeo-accent bg-animeo-warning-soft/55 text-animeo-warning backdrop-blur-[1px] handheld:border-[1.5px] handheld:bg-animeo-warning-soft",
  unavailable: "border-animeo-subtle bg-animeo-surface-alt text-animeo-muted",
  tournee: "border-place-sector bg-place-sector-soft text-place-sector-text max-xl:bg-[color-mix(in_srgb,var(--place-sector)_24%,var(--theme-surface))] handheld:border-l-0 handheld:bg-place-sector-solid handheld:text-white",
};

/** Un rendez-vous pris en secteur se montre aux couleurs du secteur, pas à celles du domicile. */
function lookOf(event: CalendarEvent): EventKind {
  return event.sector ? "tournee" : event.kind;
}


const dayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const dragDateFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/** « vendredi 5 décembre » pour une date AAAA-MM-JJ (midi : pas de bascule de fuseau). */
function dayLabel(dateId: string): string {
  return dragDateFormatter.format(new Date(`${dateId.slice(0, 10)}T12:00:00`)).toLowerCase();
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function dateIdOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function isReferenceDay(date: Date) {
  const today = new Date();
  return date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
}

/**
 * L'heure du navigateur, et seulement la sienne : nulle au rendu serveur,
 * dont l'horloge (et souvent le fuseau) diffère — sinon l'hydratation
 * échouerait sur le repère « maintenant ».
 */
function useCurrentTime(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const interval = setInterval(tick, 60000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, []);
  return now;
}

type DragState =
  | { kind: "move"; event: CalendarEvent; originDateId: string; originStartMinutes: number; grabOffsetMinutes: number; currentDay: number; currentStartMinutes: number }
  | { kind: "resize"; event: CalendarEvent; originDuration: number; currentDuration: number };

export function WeekPlanner({ dates, availability, onPendingAction, onSelectTour, onSelectBlockedSlot, onSelectSlot, onClearSlot, activeSlot = null, appointmentEvents = [], tourEvents = [], blockedEvents = [], display = DEFAULT_AGENDA_DISPLAY, onShiftDay, onSwipePeriod, highlightedAppointmentId = null, focusHighlighted = false, onSelectAppointment }: WeekPlannerProps) {
  const { appointments, saveAppointment, moveVisit } = useAppointments();
  const confirm = useConfirm();
  // Déplacement d'un rendez-vous d'une visite (chantier C6) : en attente du choix « toute la visite » ou « seulement lui ».
  const [pendingVisitMove, setPendingVisitMove] = useState<{ appointmentId: string; day: number; startMinutes: number } | null>(null);
  const [selection, setSelection] = useState<{ event: CalendarEvent; anchorRect: DOMRect } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const handheld = useHandheld();
  // Au doigt : la poignée de durée apparaît après un appui long relâché sur place.
  const [resizableEventId, setResizableEventId] = useState<string | null>(null);
  useEffect(() => {
    if (!resizableEventId) return;
    const dismiss = (event: PointerEvent) => { if (!(event.target as Element).closest?.("[data-resize-handle]")) setResizableEventId(null); };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [resizableEventId]);
  const isDayView = dates.length === 1;
  const gridTemplateColumns = `${TIME_COLUMN_VAR} repeat(${dates.length}, minmax(0,1fr))`;
  const minGridWidth = isDayView ? undefined : TIME_COLUMN_WIDTH + dates.length * MIN_DAY_COLUMN_WIDTH;
  const gridStyle = { gridTemplateColumns, "--grid-min": minGridWidth ? `${minGridWidth}px` : "auto" } as React.CSSProperties;

  // Défilement latéral : la grille défile dans son propre conteneur, et
  // l'en-tête des jours (collé en haut de la page, donc hors de ce
  // conteneur) suit par une simple translation — sans nouveau rendu.
  const scrollerRef = useRef<HTMLDivElement>(null);
  const headerTrackRef = useRef<HTMLDivElement>(null);
  const headerCornerRef = useRef<HTMLDivElement>(null);
  function syncHeader() {
    const x = scrollerRef.current?.scrollLeft ?? 0;
    if (headerTrackRef.current) headerTrackRef.current.style.transform = x ? `translateX(${-x}px)` : "";
    if (headerCornerRef.current) headerCornerRef.current.style.transform = x ? `translateX(${x}px)` : "";
  }
  // Semaine trop large pour l'écran : aujourd'hui, s'il y figure, est amené
  // en première colonne visible.
  const firstDateId = dates.length ? dateIdOf(dates[0]) : "";
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const today = dates.findIndex(isReferenceDay);
    const overflow = scroller.scrollWidth - scroller.clientWidth;
    scroller.scrollLeft = overflow > 0 && today > 0 ? Math.min(overflow, today * ((scroller.scrollWidth - timeColumnWidth(scroller)) / dates.length)) : 0;
    syncHeader();
    // Seulement quand la période change, pas à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstDateId, dates.length]);
  const allEvents = useMemo(() => [...appointmentEvents, ...tourEvents, ...blockedEvents], [appointmentEvents, tourEvents, blockedEvents]);
  // Les tournées ne prennent plus une colonne de la grille (lot 2, A05) :
  // un bandeau fin sous l'en-tête du jour.
  const tourBandEvents = useMemo(() => allEvents.filter((event) => event.kind === "tournee"), [allEvents]);

  /**
   * Le rendez-vous déplacé heurterait-il un autre rendez-vous ce jour-là ?
   * Même règle que le serveur (conflictsWith : trajet et pause dans les deux
   * sens) ; un autre élément qui démarre à la même minute bloque aussi.
   */
  /** Les rendez-vous de la visite de ce rendez-vous, dans l'ordre ; lui seul s'il n'en a pas. */
  function visitOf(appointment: (typeof appointments)[number]) {
    if (!appointment.visitGroupId) return [appointment];
    const members = appointments
      .filter((item) => item.visitGroupId === appointment.visitGroupId && item.date === appointment.date && item.status !== "cancelled")
      .sort((a, b) => a.start.localeCompare(b.start));
    return members.length > 1 ? members : [appointment];
  }

  /**
   * Le déplacement heurte-t-il un autre rendez-vous ? Un rendez-vous d'une
   * visite emmène la visite entière (`detached` : lui seul, sorti de la
   * visite) : chacun de ses rendez-vous est vérifié à sa nouvelle place.
   */
  function moveConflicts(appointmentId: string | undefined, eventId: string, day: number, startMinutes: number, detached = false): boolean {
    const moved = appointments.find((item) => item.id === appointmentId);
    const targetDateId = dateIdOf(dates[day]);
    const targetStart = minutesToTime(startMinutes);
    const members = moved && !detached ? visitOf(moved) : moved ? [moved] : [];
    const memberIds = new Set(members.map((member) => member.id));
    if (allEvents.some((event) => event.id !== eventId && !memberIds.has(event.appointmentId ?? "") && event.day === day && event.start === targetStart)) return true;
    if (!moved) return false;
    const offset = toMinutes(moved.start) - toMinutes(members[0].start);
    const starts = chainVisitStarts(startMinutes - offset, members.map((member) => member.duration));
    return members.some((member, index) => appointments.some((item) => !memberIds.has(item.id) && item.status !== "cancelled" && item.date === targetDateId
      && conflictsWith({ start: starts[index], duration: member.duration, mode: member.mode }, { start: toMinutes(item.start), duration: item.duration, mode: item.mode }, availability)));
  }
  // Géométrie de la grille : la hauteur d'une ligne vient de la densité, sa
  // durée de l'intervalle. Les rendez-vous, eux, gardent leur vraie durée.
  const pxPerMinute = pixelsPerMinute(display);
  const hourHeight = pxPerMinute * 60;
  // La plage choisie, strictement : ce qui en sort est signalé dans sa colonne.
  const startHour = display.dayStart;
  const endHour = display.dayEnd;
  const plannerHeight = (endHour - startHour) * hourHeight;

  // Clavier : une case active dans la grille, déplacée aux flèches ; Entrée
  // ou Espace ouvre les mêmes actions qu'un clic.
  const [keyboardCursor, setKeyboardCursor] = useState<{ day: number; minutes: number } | null>(null);
  const regionRef = useRef<HTMLDivElement>(null);
  const startSwipe = usePeriodSwipe(regionRef, (delta) => onSwipePeriod?.(delta));
  // Menu ouvert au clavier : à sa fermeture (Échap), le focus revient dans la
  // grille plutôt que de se perdre — sauf si une fenêtre l'a pris entre-temps —
  // et sur la case d'où le menu est parti, pas sur l'heure courante.
  const openedByKeyboardRef = useRef(false);
  const resumeCursorRef = useRef<{ day: number; minutes: number } | null>(null);
  // Focus reçu d'un clic de souris : pas de case clavier affichée. Elle
  // n'apparaît qu'au clavier (Tab, ou première flèche).
  const pointerFocusRef = useRef(false);
  useEffect(() => {
    if (activeSlot || !openedByKeyboardRef.current) return;
    openedByKeyboardRef.current = false;
    if (document.activeElement === document.body) regionRef.current?.focus();
  }, [activeSlot]);
  const keyboardHintId = useId();
  const cursorStep = display.slotMinutes;

  function dayContext(day: number) {
    const bounds = selectionBoundsFor(startHour, endHour, cursorStep, allEvents.filter((event) => event.day === day));
    return { bounds, closedAt: closedAtFor(getDayAvailability(dates[day], availability)) };
  }

  function initialKeyboardCursor() {
    const today = dates.findIndex(isReferenceDay);
    const current = now ?? new Date();
    const nowMinutes = current.getHours() * 60 + current.getMinutes();
    const minutes = today >= 0 && nowMinutes >= startHour * 60 && nowMinutes < endHour * 60
      ? Math.floor(nowMinutes / cursorStep) * cursorStep
      : startHour * 60;
    return { day: Math.max(0, today), minutes };
  }

  function describeCursor(cursor: { day: number; minutes: number }): string {
    const date = cursorDateFormatter.format(dates[cursor.day]);
    const time = minutesToTime(cursor.minutes);
    const { bounds, closedAt } = dayContext(cursor.day);
    if (bounds.busy.some((interval) => cursor.minutes >= interval.start && cursor.minutes < interval.end)) return `${date}, ${time} : occupé.`;
    if (closedAt(cursor.minutes)) return `${date}, ${time} : fermé. Entrée pour les actions.`;
    return `Créer un rendez-vous ${date} à ${time}`;
  }

  function handleGridKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (!keyboardCursor) {
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", " "].includes(event.key)) return;
      event.preventDefault();
      setKeyboardCursor(initialKeyboardCursor());
      return;
    }
    const { day, minutes } = keyboardCursor;
    const last = endHour * 60 - cursorStep;
    let next: { day: number; minutes: number } | null = null;
    if (event.key === "ArrowUp") next = { day, minutes: Math.max(startHour * 60, minutes - cursorStep) };
    else if (event.key === "ArrowDown") next = { day, minutes: Math.min(last, minutes + cursorStep) };
    else if (event.key === "ArrowLeft") next = { day: Math.max(0, day - 1), minutes };
    else if (event.key === "ArrowRight") next = { day: Math.min(dates.length - 1, day + 1), minutes };
    if (next) {
      event.preventDefault();
      setKeyboardCursor(next);
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!onSelectSlot || !gridRef.current) return;
    const { bounds, closedAt } = dayContext(day);
    const selected = selectionFromClick(day, minutes, bounds);
    if (!selected) return;
    const grid = gridRef.current.getBoundingClientRect();
    const columnWidth = (grid.width - timeColumnWidth(gridRef.current)) / dates.length;
    const rect = new DOMRect(
      grid.left + timeColumnWidth(gridRef.current) + day * columnWidth,
      grid.top + (selected.startMinutes - startHour * 60) * pxPerMinute,
      columnWidth,
      (selected.endMinutes - selected.startMinutes) * pxPerMinute,
    );
    openedByKeyboardRef.current = true;
    resumeCursorRef.current = keyboardCursor;
    onSelectSlot(selected, dates[day], rect, closedAt(selected.startMinutes), "keyboard", bounds);
  }

  // La case active reste visible : la page défile jusqu'à elle si besoin.
  useEffect(() => {
    if (!keyboardCursor) return;
    document.querySelector<HTMLElement>("[data-testid='agenda-keyboard-cursor']")?.scrollIntoView({ block: "nearest" });
  }, [keyboardCursor]);
  const now = useCurrentTime();
  const gridRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const observer = new ResizeObserver(() => setNarrow((grid.clientWidth - timeColumnWidth(grid)) / dates.length < NARROW_DAY_COLUMN));
    observer.observe(grid);
    return () => observer.disconnect();
  }, [dates.length]);
  const dragRef = useRef<DragState | null>(null);
  // Le jour affiché peut changer pendant le geste : le relâchement lit le
  // dernier rendu, pas celui où le doigt s'est posé.
  const finishDragRef = useRef<() => Promise<void>>(async () => {});
  const shiftDayRef = useRef(onShiftDay);
  const justDraggedRef = useRef(false);
  // Seul le clic émis au relâchement est ignoré : un rendez-vous lâché
  // ailleurs ne doit pas faire ignorer, bien plus tard, le clic sur une carte.
  const dragEndedAtRef = useRef(0);
  // Rendez-vous dont le déplacement tactile est armé : sert au retour visuel
  // « mode déplacement » et n'a aucun effet à la souris.
  const [armedEventId, setArmedEventId] = useState<string | null>(null);
  const releaseTouchScrollRef = useRef<(() => void) | null>(null);

  // Le verrou de défilement tactile vit sur window : un démontage pendant un
  // déplacement armé (changement de semaine, navigation) le laisserait actif
  // et figerait le défilement de la page.
  useEffect(() => () => { releaseTouchScrollRef.current?.(); }, []);

  function handleSelectEvent(event: CalendarEvent, anchorRect: DOMRect) {
    if (justDraggedRef.current) {
      justDraggedRef.current = false;
      if (elapsedSince(dragEndedAtRef.current) < 500) return;
    }
    if (event.appointmentId) { onSelectAppointment?.(event.appointmentId); setSelection({ event, anchorRect }); return; }
    if (event.tourId) { onSelectTour(event.tourId, anchorRect); return; }
    if (event.blockedSlotId) { onSelectBlockedSlot(event.blockedSlotId, anchorRect); return; }
  }

  function closeSelection() {
    setSelection(null);
  }

  const selectedAppointment = selection?.event.appointmentId
    ? appointments.find((item) => item.id === selection.event.appointmentId)
    : undefined;

  /**
   * Geste tactile sécurisé (doigt, stylet) : le déplacement d'un rendez-vous
   * n'est jamais déclenché par le premier mouvement du doigt. Il faut un
   * appui maintenu et immobile — tout mouvement avant la fin du délai annule
   * l'armement et laisse le navigateur faire défiler l'agenda. Sans cela, un
   * simple défilement vertical replanifiait le rendez-vous touché au départ.
   * La souris garde le glissement immédiat : il n'y a pas d'ambiguïté entre
   * glisser et faire défiler avec un pointeur fin.
   */
  function withTouchArming(event: CalendarEvent, pointerEvent: React.PointerEvent, startDrag: () => void) {
    if (pointerEvent.pointerType === "mouse") { startDrag(); return; }

    const startClientX = pointerEvent.clientX;
    const startClientY = pointerEvent.clientY;
    const card = pointerEvent.target as HTMLElement;
    let settled = false;

    function cleanup() {
      window.clearTimeout(holdTimer);
      window.removeEventListener("pointermove", handleHoldMove);
      window.removeEventListener("pointerup", handleHoldEnd);
      window.removeEventListener("pointercancel", handleHoldEnd);
    }

    function handleHoldMove(moveEvent: PointerEvent) {
      if (Math.abs(moveEvent.clientX - startClientX) <= TOUCH_HOLD_TOLERANCE_PX && Math.abs(moveEvent.clientY - startClientY) <= TOUCH_HOLD_TOLERANCE_PX) return;
      settled = true;
      cleanup();
    }

    function handleHoldEnd() {
      settled = true;
      cleanup();
    }

    const holdTimer = window.setTimeout(() => {
      cleanup();
      if (settled) return;
      setArmedEventId(event.id);
      lockTouchScroll(card);
      // Un appui long n'a aucun signal visible par lui-même : vibration
      // courte quand l'appareil la propose, en plus du retour visuel porté
      // par armedEventId.
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(25);
      // Le doigt sera relevé sur le rendez-vous : sans ça, le relâchement
      // rouvrirait la fiche par-dessus le déplacement qui vient d'avoir lieu.
      justDraggedRef.current = true;
      startDrag();
    }, TOUCH_HOLD_MS);

    window.addEventListener("pointermove", handleHoldMove);
    window.addEventListener("pointerup", handleHoldEnd);
    window.addEventListener("pointercancel", handleHoldEnd);
  }

  /**
   * `touch-action` ne suffit pas une fois le geste commencé : le navigateur a
   * déjà arbitré entre défilement et glissement au premier contact. Un
   * écouteur touchmove non passif qui refuse l'événement est le seul moyen
   * fiable de figer le défilement pendant un déplacement armé.
   */
  function lockTouchScroll(target: HTMLElement | null) {
    const prevent = (touchEvent: TouchEvent) => { if (touchEvent.cancelable) touchEvent.preventDefault(); };
    window.addEventListener("touchmove", prevent, { passive: false });
    // Sur la carte aussi : si elle quitte la page pendant le geste (jour
    // voisin), ses événements ne remontent plus jusqu'à la fenêtre.
    target?.addEventListener("touchmove", prevent, { passive: false });
    releaseTouchScrollRef.current = () => {
      window.removeEventListener("touchmove", prevent);
      target?.removeEventListener("touchmove", prevent);
      releaseTouchScrollRef.current = null;
    };
  }

  function disarmTouch() {
    releaseTouchScrollRef.current?.();
    setArmedEventId(null);
  }

  function beginMove(event: CalendarEvent, pointerEvent: React.PointerEvent) {
    if (!gridRef.current) return;
    const startClientX = pointerEvent.clientX;
    const startClientY = pointerEvent.clientY;
    const gridTop = gridRef.current.getBoundingClientRect().top;
    const pointerAbsoluteMinutesAtStart = startHour * 60 + ((startClientY - gridTop) / hourHeight) * 60;
    const grabOffsetMinutes = pointerAbsoluteMinutesAtStart - toMinutes(event.start);
    const originDateId = dateIdOf(dates[event.day]);
    const touch = pointerEvent.pointerType !== "mouse";
    let started = false;
    let edgeFrame = 0;
    let sideSince = 0;

    function handleMove(moveEvent: PointerEvent) {
      if (!started) {
        if (Math.abs(moveEvent.clientX - startClientX) < DRAG_THRESHOLD_PX && Math.abs(moveEvent.clientY - startClientY) < DRAG_THRESHOLD_PX) return;
        started = true;
        justDraggedRef.current = true;
      }
      last = { clientX: moveEvent.clientX, clientY: moveEvent.clientY };
      place(last);
      if (touch && !edgeFrame) edgeFrame = requestAnimationFrame(followEdges);
    }

    let last = { clientX: startClientX, clientY: startClientY };

    /**
     * Au doigt, on ne voit qu'une partie de la journée : tenu près du haut ou
     * du bas, le rendez-vous fait défiler la grille ; tenu sur un côté en vue
     * Jour, il passe au jour voisin (chantier téléphone, lot 2).
     */
    function followEdges(time: number) {
      edgeFrame = requestAnimationFrame(followEdges);
      const header = regionRef.current?.querySelector("[data-testid='agenda-day-header']")?.getBoundingClientRect().bottom ?? 0;
      const nav = document.querySelector("[data-bottom-nav]")?.getBoundingClientRect();
      const bottomBar = nav?.height ? window.innerHeight - nav.top : 0;
      const above = Math.max(0, header + DRAG_SCROLL_EDGE_PX - last.clientY);
      const below = Math.max(0, last.clientY - (window.innerHeight - bottomBar - DRAG_SCROLL_EDGE_PX));
      if (above || below) {
        const depth = Math.min(1, (above || below) / DRAG_SCROLL_EDGE_PX);
        window.scrollBy({ top: (above ? -1 : 1) * Math.max(2, depth * DRAG_SCROLL_MAX_PX), behavior: "instant" });
        place(last);
      }
      const side = last.clientX < DRAG_SIDE_EDGE_PX ? -1 : last.clientX > window.innerWidth - DRAG_SIDE_EDGE_PX ? 1 : 0;
      if (!side || !shiftDayRef.current) { sideSince = 0; return; }
      if (!sideSince) { sideSince = time; return; }
      if (time - sideSince < DRAG_SIDE_HOLD_MS) return;
      sideSince = time;
      shiftDayRef.current(side);
      navigator.vibrate?.(15);
    }

    function place(moveEvent: { clientX: number; clientY: number }) {
      if (!gridRef.current) return;
      const gridRect = gridRef.current.getBoundingClientRect();
      const timeColumn = timeColumnWidth(gridRef.current);
      const columnWidth = (gridRect.width - timeColumn) / dates.length;
      const relativeX = moveEvent.clientX - gridRect.left - timeColumn;
      const day = Math.min(dates.length - 1, Math.max(0, Math.floor(relativeX / columnWidth)));
      const pointerAbsoluteMinutes = startHour * 60 + ((moveEvent.clientY - gridRect.top) / hourHeight) * 60;
      const rawMinutes = pointerAbsoluteMinutes - grabOffsetMinutes;
      const snapped = Math.round(rawMinutes / SNAP_MINUTES) * SNAP_MINUTES;
      const clamped = Math.min(endHour * 60 - event.duration, Math.max(startHour * 60, snapped));
      const next: DragState = { kind: "move", event, originDateId, originStartMinutes: toMinutes(event.start), grabOffsetMinutes, currentDay: day, currentStartMinutes: clamped };
      dragRef.current = next;
      setDrag(next);
    }

    // pointercancel autant que pointerup : sur mobile, le navigateur reprend
    // parfois la main sur le geste (défilement, menu système) et annule le
    // pointeur sans jamais émettre pointerup — les écouteurs restaient alors
    // attachés et le rendez-vous figé en cours de déplacement.
    function handleUp(upEvent: PointerEvent) {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      cancelAnimationFrame(edgeFrame);
      // Appui long relâché sur place : on montre la poignée de durée.
      if (touch && !started && upEvent.type === "pointerup") setResizableEventId(event.id);
      void finishDragRef.current();
    }

    withTouchArming(event, pointerEvent, () => {
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    });
  }

  function beginResize(event: CalendarEvent, pointerEvent: React.PointerEvent) {
    const startClientY = pointerEvent.clientY;
    const originDuration = event.duration;
    let started = false;

    function handleMove(moveEvent: PointerEvent) {
      if (!started) {
        if (Math.abs(moveEvent.clientY - startClientY) < DRAG_THRESHOLD_PX) return;
        started = true;
        justDraggedRef.current = true;
      }
      const deltaMinutes = Math.round(((moveEvent.clientY - startClientY) / hourHeight) * 60 / SNAP_MINUTES) * SNAP_MINUTES;
      const startMinutes = toMinutes(event.start);
      const maxDuration = endHour * 60 - startMinutes;
      const nextDuration = Math.min(maxDuration, Math.max(SNAP_MINUTES, originDuration + deltaMinutes));
      const next: DragState = { kind: "resize", event, originDuration, currentDuration: nextDuration };
      dragRef.current = next;
      setDrag(next);
    }

    // pointercancel autant que pointerup : sur mobile, le navigateur reprend
    // parfois la main sur le geste (défilement, menu système) et annule le
    // pointeur sans jamais émettre pointerup — les écouteurs restaient alors
    // attachés et le rendez-vous figé en cours de déplacement.
    function handleUp() {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      void finishDragRef.current();
    }

    function start() {
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    }
    // La poignée du doigt ne se montre qu'après un appui long : elle répond aussitôt.
    if ((pointerEvent.target as HTMLElement).closest("[data-resize-handle]")) start();
    else withTouchArming(event, pointerEvent, start);
  }

  async function finishDrag() {
    const state = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    disarmTouch();
    dragEndedAtRef.current = elapsedSince(0);
    if (!state) return;
    if (state.kind === "resize") setResizableEventId(null);

    const original = appointments.find((item) => item.id === state.event.appointmentId);
    if (!original) return;

    if (state.kind === "move") {
      if (dateIdOf(dates[state.currentDay]) === state.originDateId && state.currentStartMinutes === state.originStartMinutes) return;
      if (visitOf(original).length > 1) {
        setPendingVisitMove({ appointmentId: original.id, day: state.currentDay, startMinutes: state.currentStartMinutes });
        return;
      }
      const targetDate = dates[state.currentDay];
      const targetStart = minutesToTime(state.currentStartMinutes);
      const { open, intervals } = getDayAvailability(targetDate, availability);
      const closed = !open || !isOpenAt(intervals, state.currentStartMinutes);
      const conflict = moveConflicts(state.event.appointmentId, state.event.id, state.currentDay, state.currentStartMinutes);
      if (closed || conflict) {
        notify.error("Ce créneau n’est pas disponible : choisissez un autre horaire.");
        return;
      }
      const label = dragDateFormatter.format(targetDate);
      // Un rendez-vous ne change jamais d'horaire sur un simple lâcher :
      // un glissement involontaire déplacerait le rendez-vous d'un client.
      const moveConfirmed = await confirm({
        ...moveConfirmCopy(original.status),
        message: `${original.animalName} (${original.clientName})
Du ${dayLabel(original.date)} à ${original.start}
Au ${label.charAt(0).toLowerCase()}${label.slice(1)} à ${targetStart}`,
        destructive: false,
      });
      if (!moveConfirmed) return;
      const result = await saveAppointment({ ...original, date: dateIdOf(targetDate), start: targetStart });
      if (!result.ok) { notify.error(result.error ?? "Une erreur est survenue."); return; }
      // Le bloc se déplace visuellement, mais confirmer le jour/heure exact
      // en texte reste utile — un agenda chargé rend le nouvel emplacement
      // moins évident qu'il n'y paraît.
      notify.success(`Rendez-vous ${deNom(original.animalName)} déplacé au ${label.charAt(0).toLowerCase()}${label.slice(1)} à ${targetStart}.`);

      // Avertissement d'incompatibilité géographique (refonte tournées,
      // phase 3.3) : purement indicatif, après coup — le glisser-déposer n'a
      // pas de formulaire où l'afficher avant l'enregistrement, contrairement
      // à AppointmentForm.
      if (original.mode === "home" && original.latitude != null && original.longitude != null) {
        const warnings = await checkGeographicWarningAction({
          date: dateIdOf(targetDate),
          start: targetStart,
          duration: original.duration,
          mode: original.mode,
          latitude: original.latitude,
          longitude: original.longitude,
          excludeId: original.id,
        });
        for (const warning of warnings) {
          notify.info(formatGeoWarningMessage(warning.direction, warning.neighborLabel, warning.travelMinutes, warning.gapMinutes));
        }
      }
    } else {
      if (state.currentDuration === state.originDuration) return;
      const resizeConfirmed = await confirm({
        title: "Changer la durée ?",
        message: `${original.animalName} (${original.clientName}), le ${dayLabel(original.date)} à ${original.start} : ${state.originDuration} min → ${state.currentDuration} min.`,
        confirmLabel: "Changer la durée",
        destructive: false,
      });
      if (!resizeConfirmed) return;
      const result = await saveAppointment({ ...original, duration: state.currentDuration });
      if (!result.ok) { notify.error(result.error ?? "Une erreur est survenue."); return; }
      notify.success(`Durée du rendez-vous ${deNom(original.animalName)} mise à jour (${state.currentDuration} min).`);
    }
  }

  useEffect(() => {
    finishDragRef.current = finishDrag;
    shiftDayRef.current = onShiftDay;
  });

  /**
   * Choix fait pour une visite : toute la visite (ses rendez-vous restent
   * enchaînés, celui qu'on a glissé tombe là où on l'a lâché), ou seulement
   * ce rendez-vous, qui quitte la visite.
   */
  async function applyVisitMove(scope: "visit" | "single") {
    const pending = pendingVisitMove;
    setPendingVisitMove(null);
    if (!pending) return;
    const original = appointments.find((item) => item.id === pending.appointmentId);
    if (!original) return;
    const targetDate = dates[pending.day];
    const targetDateId = dateIdOf(targetDate);
    const label = dragDateFormatter.format(targetDate);
    const when = `${label.charAt(0).toLowerCase()}${label.slice(1)}`;
    if (moveConflicts(original.id, original.id, pending.day, pending.startMinutes, scope === "single")) {
      notify.error("Ce créneau n’est pas disponible : choisissez un autre horaire.");
      return;
    }
    if (scope === "visit" && original.visitGroupId) {
      const members = visitOf(original);
      const offset = toMinutes(original.start) - toMinutes(members[0].start);
      const visitStart = minutesToTime(pending.startMinutes - offset);
      const result = await moveVisit(original.visitGroupId, targetDateId, visitStart);
      if (!result.ok) { notify.error(result.error ?? "Une erreur est survenue."); return; }
      notify.success(`Visite déplacée au ${when} à ${visitStart} (${members.map((member) => member.animalName).join(", ")}).`);
      return;
    }
    const targetStart = minutesToTime(pending.startMinutes);
    const result = await saveAppointment({ ...original, date: targetDateId, start: targetStart, detachFromVisit: true });
    if (!result.ok) { notify.error(result.error ?? "Une erreur est survenue."); return; }
    notify.success(`Rendez-vous ${deNom(original.animalName)} déplacé au ${when} à ${targetStart}, hors de la visite.`);
  }

  // Recalculé à chaque rendu du glisser : quelques comparaisons, pas de quoi mémoriser.
  // Tenu au doigt sur un autre jour que le sien : il n'est plus dans la liste du
  // jour affiché, sa carte reste pourtant là, invisible, pour porter le geste.
  const heldEvent = drag?.kind === "move" && !allEvents.some((event) => event.id === drag.event.id) ? drag.event : null;
  const dragValid = (() => {
    if (!drag || drag.kind !== "move") return true;
    const targetDate = dates[drag.currentDay];
    const { open, intervals } = getDayAvailability(targetDate, availability);
    if (!open || !isOpenAt(intervals, drag.currentStartMinutes)) return false;
    return !moveConflicts(drag.event.appointmentId, drag.event.id, drag.currentDay, drag.currentStartMinutes);
  })();

  return (
    <>
      {/* overflow-clip et non overflow-hidden : les deux découpent les coins
          arrondis, mais seul le second crée un conteneur de défilement — qui
          empêcherait l'en-tête des jours de rester collé en haut de la page. */}
      <Card className="overflow-clip max-sm:-mx-2 handheld:bg-transparent! max-xl:border-0 max-xl:bg-transparent max-xl:shadow-none">
        {/* Défilement vertical : celui de la page, pour que l'en-tête des
            jours reste collé en haut (sous la barre du téléphone). Défilement
            latéral : seulement quand les colonnes passeraient sous
            MIN_DAY_COLUMN_WIDTH, dans le conteneur de la grille. */}
        <div
          ref={regionRef}
          role="region"
          aria-label={isDayView ? "Planning du jour" : "Planning de la semaine"}
          aria-describedby={keyboardHintId}
          tabIndex={0}
          onPointerDownCapture={() => { pointerFocusRef.current = true; }}
          onPointerDown={onSwipePeriod ? startSwipe : undefined}
          onFocus={(event) => {
            const fromPointer = pointerFocusRef.current;
            pointerFocusRef.current = false;
            if (event.target !== event.currentTarget || keyboardCursor || fromPointer) return;
            setKeyboardCursor(resumeCursorRef.current ?? initialKeyboardCursor());
            resumeCursorRef.current = null;
          }}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setKeyboardCursor(null); }}
          onKeyDown={handleGridKeyDown}
          className={`relative outline-none ${onSwipePeriod ? "swipe-region" : ""} ${TIME_COLUMN_CLASS}`}
        >
          <p id={keyboardHintId} className="sr-only">Flèches : passer d’un créneau à l’autre. Entrée : actions du créneau.</p>
          <p aria-live="polite" className="sr-only">{keyboardCursor ? describeCursor(keyboardCursor) : ""}</p>
          <div>
            <div
              className="sticky top-16 z-[32] overflow-clip border-b border-animeo-border bg-animeo-surface-alt md:top-[var(--topbar-bottom)] max-xl:border-b-0 max-xl:bg-animeo-bg handheld:top-[var(--page-bar-h)]"
              data-testid="agenda-day-header"
            >
              {isDayView && onShiftDay ? <DayStrip date={dates[0]} onShift={onShiftDay} /> : null}
              {isDayView && onShiftDay && tourBandEvents.length > 0 ? (
                <div className="px-1.5 pb-1.5 xl:hidden"><TourBand events={tourBandEvents} onSelect={onSelectTour} /></div>
              ) : null}
              <div
                ref={headerTrackRef}
                className={`grid will-change-transform xl:min-w-[var(--grid-min)] ${isDayView && onShiftDay ? "max-xl:hidden" : ""}`}
                style={gridStyle}
              >
              <div ref={headerCornerRef} className="relative z-[1] border-r border-animeo-border bg-animeo-surface-alt max-xl:border-r-0 max-xl:bg-animeo-bg" />
              {dates.map((date, dayIndex) => {
                const active = isReferenceDay(date);

                return (
                  <div key={date.toISOString()} className="swipe-follow border-r border-animeo-border px-2 py-3 text-center last:border-r-0 max-xl:min-w-0 max-xl:border-r-0 sm:max-xl:px-1 max-xl:py-2 max-sm:px-0.5" data-testid="agenda-day-heading">
                    <p className={`text-xs font-medium text-animeo-muted max-xl:lowercase ${active ? "max-xl:font-bold max-xl:text-animeo" : ""}`}>
                      {dayFormatter.format(date).replace(".", "")}
                    </p>
                    <span className={`mx-auto mt-1 flex h-8 w-8 items-center justify-center rounded-xl text-sm font-black max-xl:mt-0.5 max-xl:h-9 max-xl:w-9 max-xl:rounded-full max-xl:text-lg max-xl:tabular-nums ${active ? "bg-animeo text-white" : "text-animeo-dark"}`}>
                      {date.getDate()}
                    </span>
                    <TourBand events={tourBandEvents.filter((event) => event.day === dayIndex)} onSelect={onSelectTour} />
                  </div>
                );
              })}
              </div>
            </div>

            <div
              ref={scrollerRef}
              onScroll={minGridWidth ? syncHeader : undefined}
              // overflow-y-hidden : un défilement latéral ne doit jamais
              // ajouter un ascenseur vertical dans la carte.
              className={minGridWidth ? "overflow-x-auto overflow-y-hidden overscroll-x-contain max-xl:overflow-clip" : undefined}
              // Une semaine sans rendez-vous n'a rien à atteindre au clavier :
              // la zone elle-même doit pouvoir défiler aux flèches.
              tabIndex={minGridWidth ? 0 : undefined}
              data-testid="agenda-grid-scroller"
            >
            <div ref={gridRef} className="relative grid xl:min-w-[var(--grid-min)]" style={gridStyle}>
              <TimeColumn
                startHour={startHour}
                endHour={endHour}
                plannerHeight={plannerHeight}
                pxPerMinute={pxPerMinute}
                nowMinutes={now && dates.some(isReferenceDay) ? now.getHours() * 60 + now.getMinutes() : null}
              />
              {dates.map((date, dayIndex) => (
                <DayColumn
                  // Vue Jour : la même colonne d'un jour à l'autre, pour que le
                  // rendez-vous tenu au doigt garde son élément en changeant de jour.
                  key={isDayView ? "day" : date.toISOString()}
                  heldEvent={dayIndex === 0 ? heldEvent : null}
                  handheld={handheld}
                  isDayView={isDayView}
                  resizableEventId={resizableEventId}
                  resizeDuration={drag?.kind === "resize" ? drag.currentDuration : null}
                  date={date}
                  now={now}
                  availability={availability}
                  startHour={startHour}
                  endHour={endHour}
                  plannerHeight={plannerHeight}
                  pxPerMinute={pxPerMinute}
                  slotMinutes={display.slotMinutes}
                  rowHeight={rowHeightFor(display)}
                  showClosedZones={display.showClosedZones}
                  narrow={narrow}
                  keyboardCursor={keyboardCursor && keyboardCursor.day === dayIndex ? keyboardCursor.minutes : null}
                  events={allEvents.filter((event) => event.day === dayIndex && event.kind !== "tournee")}
                  draggedEventId={drag?.event.id ?? null}
                  armedEventId={armedEventId}
                  onPendingAction={onPendingAction}
                  onSelectEvent={handleSelectEvent}
                  onBeginMove={beginMove}
                  onBeginResize={beginResize}
                  selectedEventId={selection?.event.id ?? null}
                  highlightedAppointmentId={highlightedAppointmentId}
                  focusHighlighted={focusHighlighted}
                  slotInterval={display.slotMinutes}
                  dayIndex={dayIndex}
                  activeSlot={activeSlot && activeSlot.day === dayIndex ? activeSlot : null}
                  onSelectSlot={onSelectSlot ? (slot, rect, closed, pointerType, bounds) => onSelectSlot(slot, date, rect, closed, pointerType, bounds) : undefined}
                  onClearSlot={onClearSlot}
                />
              ))}

              {drag ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute z-40"
                  style={{
                    top: ((drag.kind === "move" ? drag.currentStartMinutes : toMinutes(drag.event.start)) - startHour * 60) * pxPerMinute,
                    height: (drag.kind === "resize" ? drag.currentDuration : drag.event.duration) * pxPerMinute,
                    left: `calc(${TIME_COLUMN_VAR} + ${drag.kind === "move" ? drag.currentDay : drag.event.day} * (100% - ${TIME_COLUMN_VAR}) / ${dates.length})`,
                    width: `calc((100% - ${TIME_COLUMN_VAR}) / ${dates.length})`,
                  }}
                >
                  <div className={`h-full overflow-hidden rounded-xl border-2 border-dashed p-1.5 text-[11px] font-bold leading-tight ${dragValid ? "border-animeo bg-animeo/10 text-animeo-dark" : "border-animeo-error bg-animeo-error/10 text-animeo-danger"}`}>
                    <p>{drag.event.animal ?? drag.event.title}</p>
                    <p className="mt-0.5 font-black">
                      {drag.kind === "move" ? minutesToTime(drag.currentStartMinutes) : drag.event.start}
                      {" · "}
                      {drag.kind === "resize" ? `${drag.currentDuration} min` : `${drag.event.duration} min`}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
            </div>
          </div>
        </div>
      </Card>

      {pendingVisitMove ? (() => {
        const original = appointments.find((item) => item.id === pendingVisitMove.appointmentId);
        const members = original ? visitOf(original) : [];
        return (
          <ChoiceModal
            title="Déplacer la visite ?"
            message={`${original?.animalName ?? "Ce rendez-vous"} fait partie d’une visite (${members.map((member) => member.animalName).join(", ")}).`}
            choices={[
              { label: "Déplacer toute la visite", tone: "primary", onSelect: () => void applyVisitMove("visit") },
              { label: "Seulement ce rendez-vous", onSelect: () => void applyVisitMove("single") },
            ]}
            onClose={() => setPendingVisitMove(null)}
          />
        );
      })() : null}

      {selection && selectedAppointment ? (
        <AgendaEventPopover
          key={selectedAppointment.id}
          appointment={selectedAppointment}
          anchorRect={selection.anchorRect}
          onSave={saveAppointment}
          onClose={closeSelection}
        />
      ) : null}
    </>
  );
}

const stripWeekdayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const stripDateFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/**
 * Tournées du jour en bandeau fin (lot 2, A05) : nom, horaires et nombre de
 * rendez-vous. Un appui ouvre la tournée, comme le bloc de la grille avant.
 */
function TourBand({ events, onSelect }: { events: CalendarEvent[]; onSelect: (tourId: string, anchorRect: DOMRect) => void }) {
  if (events.length === 0) return null;
  return (
    <ul className="@container mt-2 space-y-1 text-left">
      {events.map((event) => {
        const end = minutesToTime(toMinutes(event.start) + event.duration);
        return (
          <li key={event.id}>
            <button
              type="button"
              onClick={(click) => { if (event.tourId) onSelect(event.tourId, click.currentTarget.getBoundingClientRect()); }}
              title={`${event.title} · ${event.start} – ${end} · ${event.location ?? ""}`}
              aria-label={`Intervention ${event.title}, de ${event.start} à ${end}, ${event.location ?? ""}`}
              data-testid="agenda-tour-band"
              className="flex w-full min-w-0 items-center gap-1.5 rounded-md border-l-[3px] max-md:min-h-11 border-place-sector bg-place-sector-soft px-1.5 py-1 text-[11px] font-semibold text-place-sector-text transition hover:brightness-95 sm:max-xl:@max-[5rem]:px-0.5 max-sm:@max-[5rem]:border-l-2 max-sm:@max-[5rem]:px-0"
            >
              <MapPin aria-hidden="true" className="h-3 w-3 shrink-0 max-xl:@max-[5rem]:hidden" strokeWidth={2.25} />
              <span className="truncate max-xl:@max-[5rem]:line-clamp-2 max-xl:@max-[5rem]:whitespace-normal max-xl:@max-[5rem]:text-[10px] max-xl:@max-[5rem]:leading-tight max-xl:@max-[5rem]:[overflow-wrap:anywhere] max-sm:@max-[5rem]:tracking-tighter">{event.title}</span>
              <span className="ml-auto hidden shrink-0 font-medium tabular-nums @min-[9rem]:inline">{event.start}–{end}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Vue Jour sur téléphone (lot 2, A08, maquette validée) : « ‹ Lundi
 * 7 décembre › », puis la semaine en sept cases, chacune avec une à trois
 * pastilles selon le nombre de rendez-vous du jour. On voit d'un coup d'œil
 * les jours chargés et on y saute d'un appui. Tablette comprise ; sur
 * ordinateur, l'en-tête habituel reprend.
 */
function DayStrip({ date, onShift }: { date: Date; onShift: (delta: number) => void }) {
  const { appointments } = useAppointments();
  const fromMonday = (date.getDay() + 6) % 7;
  const days = Array.from({ length: 7 }, (_, index) => {
    const delta = index - fromMonday;
    return { delta, day: new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta, 12) };
  });
  const counts = new Map<string, number>();
  for (const appointment of appointments) {
    if (appointment.status === "cancelled") continue;
    const id = appointment.date.slice(0, 10);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const title = stripDateFormatter.format(date);
  const stripRef = useRef<HTMLElement>(null);
  const startSwipe = usePeriodSwipe(stripRef, (delta) => onShift(delta * 7));
  return (
    <nav ref={stripRef} onPointerDown={startSwipe} aria-label="Changer de jour" className="swipe-region space-y-1.5 px-1.5 py-1.5 xl:hidden handheld:px-0 handheld:pt-0" data-testid="agenda-day-strip">
      {/* Tablette : la barre de l'agenda porte déjà la date et les flèches. */}
      {/* Au doigt : la bande et le glissement suffisent, la date reste lue. */}
      <p aria-live="polite" className="sr-only">{title}</p>
      <div className="flex items-center gap-1 handheld:hidden md:hidden">
        <IconButton label="Jour précédent" onClick={() => onShift(-1)} tooltipSide="bottom" tooltipAlign="start">
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </IconButton>
        <p aria-current="date" className="flex-1 text-center text-base font-semibold text-animeo-dark">
          {title.charAt(0).toUpperCase() + title.slice(1)}
        </p>
        <IconButton label="Jour suivant" onClick={() => onShift(1)} tooltipSide="bottom" tooltipAlign="end">
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </IconButton>
      </div>
      <div className="swipe-follow grid grid-cols-7 gap-1 handheld:gap-0">
        {days.map(({ delta, day }) => {
          const current = delta === 0;
          const weekday = stripWeekdayFormatter.format(day).replace(".", "");
          const count = counts.get(dateIdOf(day)) ?? 0;
          const today = isReferenceDay(day);
          return (
            <button
              key={delta}
              type="button"
              aria-pressed={current}
              aria-current={current ? "date" : undefined}
              aria-label={`Afficher ${stripDateFormatter.format(day)}${count ? `, ${count} rendez-vous` : ""}`}
              onClick={() => { if (!current) onShift(delta); }}
              className={`flex min-h-[3.75rem] flex-col items-center justify-center rounded-lg transition ${current ? "" : "hover:bg-animeo-soft"}`}
            >
              {/* Choisi : pastille pleine. Aujourd'hui : numéro cerclé et jour en couleur. */}
              <span className={`text-[11px] lowercase handheld:text-xs handheld:uppercase ${today ? "font-bold text-animeo" : "text-animeo-muted"}`}>{weekday.charAt(0)}<span className="handheld:hidden">{weekday.slice(1)}</span></span>
              <span className={`flex h-8 w-8 items-center justify-center rounded-full text-[15px] handheld:h-[38px] handheld:w-[38px] handheld:text-base font-bold tabular-nums ${current ? "bg-animeo text-white" : today ? "text-animeo ring-2 ring-inset ring-animeo" : "text-animeo-dark"}`}>{day.getDate()}</span>
              <span aria-hidden="true" className="mt-0.5 flex h-1 justify-center gap-0.5">
                {Array.from({ length: Math.min(3, count) }, (_, index) => <span key={index} className="h-1 w-1 rounded-full bg-animeo-muted" />)}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** Heures de la grille : une étiquette par heure, de la première à la dernière. */
function timeLabels(startHour: number, endHour: number): number[] {
  const labels: number[] = [];
  for (let hour = startHour; hour <= endHour; hour += 1) labels.push(hour * 60);
  return labels;
}

function TimeColumn({ startHour, endHour, plannerHeight, pxPerMinute, nowMinutes }: { startHour: number; endHour: number; plannerHeight: number; pxPerMinute: number; nowMinutes: number | null }) {
  const showNow = nowMinutes !== null && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;
  // sticky : sur les petites largeurs, le planning peut défiler
  // horizontalement — l'axe horaire doit rester lisible en permanence
  // plutôt que sortir de l'écran avec les premières colonnes. z-index
  // modeste : au-dessus des colonnes, sous les rendez-vous sélectionnés.
  return (
    <div
      className="sticky left-0 z-20 border-r border-animeo-border bg-animeo-surface-alt max-xl:border-r-0 max-xl:bg-animeo-bg"
      style={{ height: plannerHeight }}
      data-testid="agenda-time-column"
    >
      {/* Centrée sur sa ligne, sauf la première (sous la ligne) et la
          dernière (au-dessus) : aucune ne dépasse de la grille, ni ne passe
          sous l'en-tête des jours. */}
      {timeLabels(startHour, endHour).map((minutes, index, all) => (
        <span
          key={minutes}
          className={`absolute right-3 max-sm:right-1 text-[11px] font-bold text-animeo-muted handheld:text-xs handheld:font-medium handheld:tabular-nums ${index === 0 ? "translate-y-0.5" : index === all.length - 1 ? "-translate-y-[calc(100%+2px)]" : "-translate-y-1/2"}`}
          style={{ top: (minutes - startHour * 60) * pxPerMinute }}
        >
          {minutesToTime(minutes)}
        </span>
      ))}
      {/* L'heure actuelle, face à sa ligne : elle masque l'étiquette d'heure
          qu'elle recouvre, pour rester lisible. */}
      {showNow ? (
        <span
          className="absolute right-1.5 max-sm:right-0 max-sm:px-1 z-10 -translate-y-1/2 rounded-md bg-animeo-accent px-1.5 py-0.5 text-[11px] font-black tabular-nums text-animeo-on-accent shadow-sm handheld:hidden"
          style={{ top: (nowMinutes - startHour * 60) * pxPerMinute }}
          data-testid="agenda-now-label"
        >
          {minutesToTime(nowMinutes)}
        </span>
      ) : null}
    </div>
  );
}

function DayColumn({ heldEvent, handheld, isDayView, resizableEventId, resizeDuration, date, now, availability, startHour, endHour, plannerHeight, pxPerMinute, slotMinutes, rowHeight, showClosedZones, narrow, keyboardCursor, events: dayEvents, draggedEventId, armedEventId, onPendingAction, onSelectEvent, onBeginMove, onBeginResize, selectedEventId, highlightedAppointmentId, focusHighlighted, dayIndex, slotInterval, activeSlot, onSelectSlot, onClearSlot }: {
  /** Rendez-vous d'un autre jour, tenu au doigt : gardé, invisible, le temps du geste. */
  heldEvent: CalendarEvent | null;
  handheld: boolean;
  isDayView: boolean;
  /** Rendez-vous dont la poignée de durée est montrée (appui long, au doigt). */
  resizableEventId: string | null;
  /** Durée en cours de réglage : la poignée suit le doigt. */
  resizeDuration: number | null;
  date: Date;
  now: Date | null;
  availability: AvailabilitySettings;
  startHour: number;
  endHour: number;
  plannerHeight: number;
  pxPerMinute: number;
  slotMinutes: number;
  rowHeight: number;
  showClosedZones: boolean;
  narrow: boolean;
  /** Case active au clavier dans cette colonne (minutes), sinon null. */
  keyboardCursor: number | null;
  events: CalendarEvent[];
  draggedEventId: string | null;
  onPendingAction: WeekPlannerProps["onPendingAction"];
  onSelectEvent: (event: CalendarEvent, anchorRect: DOMRect) => void;
  armedEventId: string | null;
  onBeginMove: (event: CalendarEvent, pointerEvent: React.PointerEvent) => void;
  onBeginResize: (event: CalendarEvent, pointerEvent: React.PointerEvent) => void;
  selectedEventId: string | null;
  highlightedAppointmentId: string | null;
  focusHighlighted: boolean;
  dayIndex: number;
  /** Intervalle de la grille choisi dans « Affichage » : une case = une ligne. */
  slotInterval: number;
  activeSlot: SlotSelection | null;
  onSelectSlot?: (selection: SlotSelection, anchorRect: DOMRect, closed: boolean, pointerType: string, bounds: SelectionBounds) => void;
  onClearSlot?: () => void;
}) {
  const dayAvailability = useMemo(() => getDayAvailability(date, availability), [date, availability]);
  const closedRanges = useMemo(
    // En minutes : une fermeture de 14:15 à 14:45 n'ombre que cette demi-heure.
    () => (dayAvailability.open ? computeClosedRanges(dayAvailability.intervals, startHour * 60, endHour * 60) : [{ start: startHour * 60, end: endHour * 60 }]),
    [dayAvailability, startHour, endHour],
  );
  // Hors de la plage affichée : pas de carte, une pastille en haut ou en bas.
  const outside = useMemo(
    () => eventsOutsideRange({ dayStart: startHour, dayEnd: endHour }, dayEvents.map((event) => ({ event, start: toMinutes(event.start), end: toMinutes(event.start) + event.duration }))),
    [dayEvents, startHour, endHour],
  );
  const visibleEvents = useMemo(() => {
    const hidden = new Set([...outside.before, ...outside.after].map((item) => item.event.id));
    return dayEvents.filter((event) => !hidden.has(event.id));
  }, [dayEvents, outside]);
  const layout = useMemo(() => computeEventColumns(visibleEvents), [visibleEvents]);
  const resizable = resizableEventId ? visibleEvents.find((event) => event.id === resizableEventId && event.appointmentId && !event.option) : undefined;

  /**
   * Ce qui empêche de sélectionner : tout ce qui occupe déjà la colonne —
   * rendez-vous, tournées et créneaux bloqués. Un créneau tracé par-dessus
   * l'un d'eux serait refusé par le serveur ensuite ; autant ne pas le
   * laisser tracer.
   */
  const selectionBounds = useMemo(
    () => selectionBoundsFor(startHour, endHour, slotInterval, dayEvents),
    [startHour, endHour, slotInterval, dayEvents],
  );
  const closedAt = useMemo(() => closedAtFor(dayAvailability), [dayAvailability]);
  const nowMinutes = now ? now.getHours() * 60 + now.getMinutes() : -1;
  const showTimeLine = now !== null && isReferenceDay(date) && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;

  return (
    <div
      className="swipe-follow relative border-r border-animeo-border last:border-r-0 [background-image:var(--grid-lines)] [background-size:var(--grid-size)] max-xl:border-r-0 max-xl:bg-none!"
      style={{ height: plannerHeight, ...gridLines(rowHeight, slotMinutes, pxPerMinute) }}
    >
      {/* Sous 1280 px : une case arrondie par heure, sur le fond de la page.
          Décor seulement, l'appui passe à la couche de sélection. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 xl:hidden">
        {Array.from({ length: Math.max(0, endHour - startHour) }, (_, index) => (
          <div key={index} className="absolute inset-x-px rounded-lg bg-animeo-surface sm:inset-x-0.5 handheld:my-px handheld:rounded-[10px]" style={{ top: index * pxPerMinute * 60 + 1, height: `calc(${pxPerMinute * 60 - 2}px - var(--tile-trim, 0px))` }} />
        ))}
      </div>
      {showTimeLine ? (
        <div
          aria-hidden="true"
          data-now-line
          className="pointer-events-none absolute inset-x-0 z-30 flex items-center"
          style={{ top: (nowMinutes - startHour * 60) * pxPerMinute }}
        >
          {/* Accent assombri vers le brun du texte : 3,4:1 sur la grille,
              quand l'accent pur n'atteint pas le contraste d'un repère. */}
          <span className="-ml-[4px] h-2 w-2 shrink-0 rounded-full bg-[color-mix(in_srgb,var(--theme-accent)_70%,var(--theme-text))] ring-2 ring-animeo-surface handheld:h-2.5 handheld:w-2.5 handheld:bg-animeo-dark handheld:ring-0" />
          <div className="h-[2px] flex-1 bg-[color-mix(in_srgb,var(--theme-accent)_70%,var(--theme-text))] handheld:bg-animeo-dark" />
        </div>
      ) : null}

      {closedRanges.map((range) => (
        <div
          key={`${range.start}-${range.end}`}
          aria-hidden="true"
          // Zones fermées masquées dans l'affichage : un simple voile, sans
          // hachures. Les horaires, eux, ne changent pas.
          className={`pointer-events-none absolute inset-x-0 z-[1] ${showClosedZones ? "bg-[repeating-linear-gradient(135deg,var(--theme-surface-alt),var(--theme-surface-alt)_8px,color-mix(in_srgb,var(--theme-soft)_60%,var(--theme-surface-alt))_8px,color-mix(in_srgb,var(--theme-soft)_60%,var(--theme-surface-alt))_16px)] handheld:bg-none handheld:bg-animeo-bg/75" : "bg-animeo-surface-alt/45"}`}
          data-closed-zone={showClosedZones ? "hatched" : "muted"}
          style={{ top: (range.start - startHour * 60) * pxPerMinute, height: (range.end - range.start) * pxPerMinute }}
        >
          {showClosedZones && !dayAvailability.open && range.start === startHour * 60 && range.end === endHour * 60 ? (
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-animeo-surface/85 px-3 max-sm:px-1 max-sm:text-[10px] py-1 text-xs font-medium text-animeo-muted">
              Fermé
            </span>
          ) : null}
        </div>
      ))}

      {keyboardCursor !== null ? (
        <div
          aria-hidden="true"
          data-testid="agenda-keyboard-cursor"
          className="pointer-events-none absolute inset-x-1 z-[31] rounded-lg ring-2 ring-animeo ring-offset-1"
          style={{ top: (keyboardCursor - startHour * 60) * pxPerMinute, height: slotMinutes * pxPerMinute }}
        />
      ) : null}

      {onSelectSlot ? (
        <SlotSelectionLayer
          dayIndex={dayIndex}
          bounds={selectionBounds}
          hourHeight={pxPerMinute * 60}
          selection={activeSlot}
          closedAt={closedAt}
          onSelect={(slot, rect, closed, pointerType) => onSelectSlot(slot, rect, closed, pointerType, selectionBounds)}
          onClear={() => onClearSlot?.()}
        />
      ) : null}

      <OutsideRangeMarker position="before" items={outside.before.map((item) => item.event)} hour={startHour} onSelectEvent={onSelectEvent} />
      <OutsideRangeMarker position="after" items={outside.after.map((item) => item.event)} hour={endHour} onSelectEvent={onSelectEvent} />

      {(heldEvent ? [...visibleEvents, heldEvent] : visibleEvents).map((event) => (
        <CalendarEventCard
          key={event.id}
          handheld={handheld}
          isDayView={isDayView}
          isHeld={event === heldEvent}
          event={event}
          startHour={startHour}
          plannerHeight={plannerHeight}
          pxPerMinute={pxPerMinute}
          columnLayout={layout.get(event.id) ?? { column: 0, columns: 1 }}
          narrow={narrow}
          isDragging={event.id === draggedEventId}
          onPendingAction={onPendingAction}
          onSelectEvent={onSelectEvent}
          isArmed={armedEventId === event.id}
          onBeginMove={onBeginMove}
          onBeginResize={onBeginResize}
          isSelected={event.id === selectedEventId || event.id === resizableEventId}
          isHighlighted={Boolean(highlightedAppointmentId) && (event.id === highlightedAppointmentId || event.appointmentId === highlightedAppointmentId)}
          focusHighlighted={focusHighlighted}
        />
      ))}

      {/* Poignée de durée, au doigt : 44 px, à cheval sur le bas de la carte
          (qui coupe ce qui la dépasse, d'où sa place ici). Même geste en
          bouton : Modifier › Durée. */}
      {resizable ? (
        <div
          aria-hidden="true"
          data-resize-handle
          data-testid="agenda-resize-handle"
          onPointerDown={(pointerEvent) => { pointerEvent.stopPropagation(); onBeginResize(resizable, pointerEvent); }}
          className="absolute left-1/2 z-[35] flex h-11 w-16 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center"
          style={{ top: (toMinutes(resizable.start) + (resizeDuration ?? resizable.duration) - startHour * 60) * pxPerMinute }}
        >
          <span className="h-3.5 w-10 rounded-full border-2 border-animeo-surface bg-animeo shadow-md" />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Rendez-vous avant ou après la plage affichée : une pastille au bord de la
 * colonne (« 1 RDV avant 09:00 »). Un clic ouvre le premier ; la plage se
 * règle dans « Affichage ».
 */
function OutsideRangeMarker({ position, items, hour, onSelectEvent }: {
  position: "before" | "after";
  items: CalendarEvent[];
  hour: number;
  onSelectEvent: (event: CalendarEvent, anchorRect: DOMRect) => void;
}) {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  const first = sorted[0];
  const time = minutesToTime(hour * 60);
  const MarkerIcon = position === "before" ? ChevronUp : ChevronDown;
  const name = first.animal ?? first.title ?? "rendez-vous";
  return (
    <button
      type="button"
      onClick={(clickEvent) => onSelectEvent(first, clickEvent.currentTarget.getBoundingClientRect())}
      aria-label={`${items.length} rendez-vous ${position === "before" ? "avant" : "après"} ${time}, hors des horaires affichés : ouvrir ${name} à ${first.start}`}
      title={sorted.map((item) => `${item.start} ${item.animal ?? item.title ?? ""}`).join("\n")}
      data-testid="agenda-outside-range"
      className={`absolute inset-x-1 z-[25] flex min-h-6 items-center justify-center gap-1 rounded-md border border-animeo-border bg-animeo-surface/95 px-1 text-[11px] font-extrabold text-animeo-dark shadow-sm transition hover:border-animeo ${position === "before" ? "top-1" : "bottom-1"}`}
    >
      <MarkerIcon aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={2.5} />
      <span className="truncate">{items.length} RDV {position === "before" ? "avant" : "après"} {time}</span>
    </button>
  );
}

function CalendarEventCard({ handheld, isDayView, isHeld, event, startHour, plannerHeight, pxPerMinute, columnLayout, narrow, isDragging, isArmed, onPendingAction, onSelectEvent, onBeginMove, onBeginResize, isSelected, isHighlighted = false, focusHighlighted = false }: {
  handheld: boolean;
  isDayView: boolean;
  /** Tenu au doigt sur un autre jour : invisible, son contour suit le doigt. */
  isHeld: boolean;
  event: CalendarEvent;
  startHour: number;
  plannerHeight: number;
  pxPerMinute: number;
  columnLayout: { column: number; columns: number };
  /** Colonne trop étroite pour des boutons (semaine sur téléphone). */
  narrow: boolean;
  isDragging: boolean;
  onPendingAction: WeekPlannerProps["onPendingAction"];
  onSelectEvent: (event: CalendarEvent, anchorRect: DOMRect) => void;
  isArmed: boolean;
  onBeginMove: (event: CalendarEvent, pointerEvent: React.PointerEvent) => void;
  onBeginResize: (event: CalendarEvent, pointerEvent: React.PointerEvent) => void;
  isSelected: boolean;
  /** Entouré pour être repéré : « Voir sur l'agenda » depuis les demandes. */
  isHighlighted?: boolean;
  /** Entouré depuis un lien `?rdv=` : la carte prend aussi le focus. */
  focusHighlighted?: boolean;
}) {
  const articleRef = useRef<HTMLElement>(null);
  const isCurrent = isHighlighted && focusHighlighted;
  useEffect(() => {
    if (!isHighlighted) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior = reduced ? "auto" : "smooth";
    const bar = focusHighlighted ? document.querySelector<HTMLElement>("[data-testid='agenda-focus-bar']") : null;
    if (focusHighlighted) articleRef.current?.focus({ preventScroll: true });
    const card = articleRef.current;
    if (bar && card) {
      // Lien `?rdv=` (maquettes 5 et 9) : la barre en haut, si l'heure et le
      // nom de la carte se lisent dessous ; sinon la carte au centre, la
      // barre restant au-dessus, à un défilement près. Jamais une barre à
      // moitié cachée sous l'en-tête.
      bar.scrollIntoView({ block: "start", behavior: "auto" });
      const bottomBar = window.matchMedia("(max-width: 767px)").matches ? 112 : 0;
      if (card.getBoundingClientRect().top + 56 > window.innerHeight - bottomBar) {
        card.scrollIntoView({ block: "center", inline: "nearest", behavior });
      }
    } else {
      articleRef.current?.scrollIntoView({ block: "center", inline: "nearest", behavior });
    }
  }, [isHighlighted, focusHighlighted]);
  const isUnavailable = event.kind === "unavailable";
  const isTournee = event.kind === "tournee";
  const isPending = event.kind === "pending";
  const isSelectable = Boolean(event.appointmentId || event.tourId || event.blockedSlotId);
  // Un horaire en option ne se déplace pas : on en retient un, dans la demande.
  const isDraggable = Boolean(event.appointmentId) && !event.option;
  // Vraie durée, toujours : aucune hauteur minimale qui ferait croire qu'un
  // rendez-vous de 15 min en dure 45. Seul un plancher de lisibilité reste.
  // À cheval sur le début ou la fin de la plage affichée : la carte est
  // coupée au bord de la grille (bord plat), son heure réelle reste écrite.
  const geometry = eventGeometry(toMinutes(event.start), event.duration, startHour, pxPerMinute);
  const clippedTop = geometry.top < 0;
  const clippedBottom = geometry.top + geometry.height > plannerHeight;
  const visibleTop = Math.max(0, geometry.top);
  const position = { top: visibleTop, height: Math.min(plannerHeight, geometry.top + geometry.height) - visibleTop };
  const height = Math.max(position.height, MIN_VISIBLE_HEIGHT);
  const inset = Math.min(3, height * 0.08);
  // Les boutons d'une demande en attente demandent de la place ; sur une
  // carte plus courte, la demande se traite depuis le panneau au-dessus de
  // la grille, la cloche ou sa fiche.
  // Partagée avec un autre rendez-vous, la carte est trop étroite pour trois
  // boutons lisibles : un clic l'ouvre, comme les autres.
  // Un horaire en option (C8) n'a pas ces boutons : on en retient un dans la demande.
  // Au doigt, un appui ouvre la fiche : ces boutons y sont en grand.
  const showPendingActions = isPending && !handheld && !event.option && height >= PENDING_ACTIONS_MIN_HEIGHT && columnLayout.columns === 1 && !narrow;
  const optionLabel = event.option ? `Option ${event.option.rank}/${event.option.count}` : null;
  const selectableLabel = event.option
    ? `Ouvrir la demande ${deNom(event.client ?? "ce client")} : option ${event.option.rank} sur ${event.option.count} à ${event.start}`
    : isUnavailable
    ? `Ouvrir le créneau bloqué : ${event.title ?? "Indisponible"} à ${event.start}`
    : isTournee
      ? `Ouvrir l’intervention ${event.title ?? ""} à ${event.start}`
      : isPending
        ? `Demande de rendez-vous pour ${event.animal ?? "l’animal"} à ${event.start}`
        : `Ouvrir le rendez-vous ${deNom(event.animal ?? "l’animal")} à ${event.start}`;
  const { column, columns } = columnLayout;
  const columnWidthPercent = 100 / columns;
  const mode = eventModes[lookOf(event)];
  const ModeIcon = mode.icon;
  const name = optionLabel ? `${optionLabel} · ${event.client ?? event.animal ?? ""}` : (isUnavailable || isTournee ? event.title : event.animal) ?? mode.label;
  // Un horaire en option : son rang ne se coupe jamais, même dans une colonne étroite.
  const visualHeight = height - inset * 2;
  const size = visualHeight < TINY_EVENT_HEIGHT ? "tiny" : visualHeight < FULL_EVENT_HEIGHT ? "medium" : "full";
  // Colonne étroite : le nom passe à la ligne plutôt que de s'arrêter à trois lettres.
  const nameClassName = `truncate ${narrow && size !== "tiny" ? "whitespace-normal! text-[11px] leading-[1.15] [overflow-wrap:anywhere] @max-[3.4rem]:whitespace-nowrap! @max-[3.4rem]:text-clip @max-[3.4rem]:text-[10px] @max-[3.4rem]:tracking-tight" : ""}`;
  const nameNode = event.option ? (
    <>
      <span className="shrink-0"><span className="hidden @min-[6rem]:inline">Option </span>{event.option.rank}/{event.option.count}</span>
      <span className={`truncate ${narrow ? "@max-[3.4rem]:hidden" : ""}`}>· {event.client ?? event.animal ?? ""}</span>
    </>
  ) : event.animal && !isUnavailable && !isTournee ? (
    <>
      {/* L'espèce se voit d'un coup d'œil : silhouette dessinée par Pauline,
          puis son nom quand la carte a la place. */}
      {/* Semaine sur téléphone : la largeur va au nom, l'espèce est dans la fiche. */}
      <span className={narrow ? "hidden @min-[3.4rem]:contents" : "contents"}><SpeciesGlyph species={event.species} className="hidden h-3.5 w-3.5 @min-[4rem]:inline-block" /></span>
      <span className={nameClassName}>{name}{event.species ? <span className="hidden font-normal @min-[7rem]:inline"> · {event.species}</span> : null}</span>
    </>
  ) : <span className={nameClassName}>{name}</span>;
  const end = minutesToTime(toMinutes(event.start) + event.duration);
  // Une ligne n'apparaît que si elle tient entière, boutons d'une demande compris.
  const showClient = !narrow && visualHeight >= 54 && (!showPendingActions || visualHeight >= 86);
  const showLocation = !narrow && visualHeight >= 68 && !showPendingActions;
  // Téléphone et tablette, vue Jour : l'animal, puis où, puis quand et chez qui.
  const roomy = handheld && isDayView && columns === 1 && visualHeight >= 40;
  const place = event.location?.startsWith("Domicile") ? `${event.sector ? "En secteur" : "Domicile"} · ${event.city || event.location.replace(/^Domicile · /, "")}` : event.location;
  // Tout ce que la carte ne montre pas faute de place, en bulle au survol.
  const summary = [`${event.start} – ${end}`, name, event.species, event.client, mode.label, event.location].filter(Boolean).join(" · ");

  function handleSelect() {
    if (!isSelectable || !articleRef.current) return;
    onSelectEvent(event, articleRef.current.getBoundingClientRect());
  }

  function handleKeyDown(keyboardEvent: React.KeyboardEvent) {
    if (!isSelectable) return;
    if (keyboardEvent.key === "Enter" || keyboardEvent.key === " ") {
      keyboardEvent.preventDefault();
      handleSelect();
    }
  }

  function handlePointerDown(pointerEvent: React.PointerEvent) {
    if (!isDraggable || pointerEvent.button !== 0) return;
    onBeginMove(event, pointerEvent);
  }

  function handleResizePointerDown(pointerEvent: React.PointerEvent) {
    if (!isDraggable) return;
    pointerEvent.stopPropagation();
    onBeginResize(event, pointerEvent);
  }

  return (
    <article
      ref={articleRef}
      // Une demande en attente porte ses propres boutons (accepter, décaler,
      // refuser) : un bouton dans un bouton, les lecteurs d'écran ne
      // l'annoncent pas. La carte devient alors un simple groupe nommé, et
      // « Proposer un autre horaire » ouvre la fiche au clavier. Le clic sur la carte reste.
      role={isSelectable ? (showPendingActions ? "group" : "button") : undefined}
      tabIndex={isSelectable && !showPendingActions ? 0 : isCurrent ? -1 : undefined}
      aria-current={isCurrent ? "true" : undefined}
      onClick={isSelectable ? handleSelect : undefined}
      onKeyDown={isSelectable && !showPendingActions ? handleKeyDown : undefined}
      onPointerDown={isDraggable ? handlePointerDown : undefined}
      // Tout ce que la carte peut taire faute de place : fin, mode, client.
      aria-label={isSelectable ? `${selectableLabel}${event.species ? ` (${event.species.toLowerCase()})` : ""}, jusqu’à ${end}, ${mode.label.toLowerCase()}${event.client ? `, ${event.client}` : ""}${event.visit ? `, visite ${event.visit.index + 1} sur ${event.visit.count}` : ""}` : undefined}
      data-visit={event.visit ? `${event.visit.index + 1}/${event.visit.count}` : undefined}
      data-option={event.option ? `${event.option.rank}/${event.option.count}` : undefined}
      title={size === "full" && showLocation && columnLayout.columns === 1 ? undefined : summary}
      data-size={size}
      className={`@container group absolute scroll-mb-24 scroll-mt-[calc(var(--content-top)+7rem)] md:scroll-mb-6 overflow-hidden border-l-4 leading-tight max-sm:border-l-[3px] handheld:shadow-none ${size === "tiny" ? "rounded-md px-1.5" : `rounded-lg ${isDayView ? "handheld:rounded-xl" : ""} py-1 ${narrow ? "px-1 max-sm:pl-0.5 max-sm:pr-0" : "px-1.5"}`} ${clippedTop ? "rounded-t-none" : ""} ${clippedBottom ? "rounded-b-none" : ""} shadow-[0_4px_12px_rgb(var(--theme-shadow-rgb)/0.08)] transition ${eventStyles[lookOf(event)]} ${
        isSelectable ? "outline-none hover:-translate-y-0.5 hover:shadow-[0_10px_20px_rgb(var(--theme-shadow-rgb)/0.16)] focus-visible:ring-2 focus-visible:ring-animeo-dark" : ""
      } ${isDraggable ? "cursor-grab active:cursor-grabbing" : isSelectable ? "cursor-pointer" : ""} ${isSelected ? "-translate-y-0.5 scale-[1.02] ring-2 ring-animeo-dark ring-offset-1" : ""} ${isHighlighted ? `ring-[3px] ring-animeo-accent ring-offset-2 ${isCurrent ? "" : "motion-safe:animate-pulse"}` : ""} ${isHeld ? "invisible" : isDragging ? "opacity-30" : ""} ${isArmed ? "scale-[1.04] shadow-[0_14px_28px_rgb(var(--theme-shadow-rgb)/0.28)] ring-2 ring-animeo ring-offset-2" : ""}`}
      data-drag-armed={isArmed ? "true" : undefined}
      data-testid="agenda-event"
      style={{
        top: position.top + inset,
        height: height - inset * 2,
        // Jamais au-delà de sa journée : la largeur minimale ci-dessous repoussait le
        // dernier bloc hors du dimanche, et la semaine glissait de côté.
        left: `min(calc(${column * columnWidthPercent}% + ${narrow ? 1 : 3}px), calc(100% - ${narrow ? 25 : 27}px))`,
        width: `calc(${columnWidthPercent}% - ${narrow ? 2 : 6}px)`,
        // Cible tactile WCAG (24px) : sur des créneaux très chargés, la largeur
        // calculée par colonne peut descendre bien en-dessous — AUDIT_COMPLET.md
        // P3-30. minWidth prime sur width sans casser le calcul par pourcentage
        // dans les cas normaux ; les puces les plus à droite passent visuellement
        // par-dessus leurs voisines de gauche (index z croissant par colonne),
        // comme dans Google Calendar/Outlook.
        minWidth: "24px",
        zIndex: isSelected ? 30 : 10 + column,
        // Un appui long sur du texte déclenche sinon la sélection et le menu
        // système du navigateur mobile, qui annulent le pointeur en cours :
        // l'armement du déplacement n'atteignait jamais son délai.
        // Bloc provisoire : hachuré, pour ne pas le prendre pour un rendez-vous posé.
        ...(event.option ? { backgroundImage: "repeating-linear-gradient(135deg, transparent 0 6px, rgb(var(--theme-shadow-rgb) / 0.07) 6px 12px)" } : {}),
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        touchAction: "manipulation",
      }}
    >
      {roomy ? (
        <div className={visualHeight >= 52 ? "px-1.5 py-1" : "px-1.5"}>
          <p className="flex items-center gap-1.5 text-[15px] font-semibold leading-tight">
            <span className="truncate">{name}{event.species && !isUnavailable && !event.option ? ` · ${event.species.toLocaleLowerCase("fr-FR")}` : ""}</span>
            {event.visit ? <VisitBadge visit={event.visit} /> : null}
          </p>
          <p className="mt-0.5 truncate text-[13px] leading-tight">{isPending ? `Demande en attente · ${place ?? ""}` : place}</p>
          {visualHeight >= 68 ? <p className="mt-0.5 truncate text-[13px] leading-tight tabular-nums">{event.start} – {end}{event.client && !event.option ? ` · ${event.client}` : ""}</p> : null}
        </div>
      ) : size === "tiny" ? (
        <p className="flex h-full items-center gap-1 truncate text-[11px] font-extrabold">
          {/* Carte étroite : le nom d'abord, l'heure se lit sur la grille. */}
          <span className="hidden font-black tabular-nums @min-[5.5rem]:inline">{event.start}</span>
          {nameNode}
        </p>
      ) : size === "medium" ? (
        <div className={visualHeight >= STACKED_EVENT_HEIGHT ? "" : "flex items-baseline gap-1.5"}>
          <p className={`text-[11px] font-black tabular-nums ${visualHeight >= STACKED_EVENT_HEIGHT ? "hidden @min-[3rem]:block" : "hidden @min-[5.5rem]:block"}`}>{event.start}</p>
          <p className="flex items-center gap-1 truncate text-xs font-extrabold">
            {nameNode}
            {event.visit ? <VisitBadge visit={event.visit} /> : null}
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5">
            {/* Largeur de la carte, pas de l'écran : l'heure de fin et l'icône
                n'apparaissent que si elles tiennent sans être coupées. */}
            <p className="hidden min-w-0 flex-1 truncate text-[11px] font-black tabular-nums @min-[3rem]:block">
              {event.start}<span className="hidden @min-[8.5rem]:inline"> – {end}</span>
            </p>
            <ModeIcon aria-hidden="true" className="hidden h-3.5 w-3.5 shrink-0 @min-[4.5rem]:block" strokeWidth={2.25} />
          </div>
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs font-extrabold">
            {nameNode}
            {event.visit ? <VisitBadge visit={event.visit} /> : null}
          </p>
          {/* Sans opacité sur ces lignes : appliquée à un texte de 10 px sur
              une pastille colorée, elle les faisait passer sous le seuil de
              contraste AA. Elles héritent de la couleur de la pastille. */}
          {event.client && showClient ? <p className="truncate text-[11px] font-bold">{event.client}</p> : null}
          {showLocation ? (
            <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] font-semibold">
              {/* L'icône du lieu devant son nom (lot 2, demande de Loïc) :
                  même paire qu'à l'accueil, bâtiment ou maison. */}
              {event.location && event.appointmentId ? (event.location.startsWith("Domicile")
                ? <Home aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={2.25} />
                : <Building2 aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={2.25} />) : null}
              <span className="truncate">{event.location ?? mode.label}</span>
            </p>
          ) : null}
        </>
      )}

      {showPendingActions ? (
        <div className="mt-1.5 grid grid-cols-3 gap-1">
          <PendingButton label={appointmentLabels.acceptRequest} icon={Check} tone="hover:bg-animeo hover:text-white" onClick={() => onPendingAction("Accepté", event)} />
          <PendingButton label={appointmentLabels.proposeOtherTime} icon={ArrowLeftRight} tone="hover:bg-white hover:text-animeo-dark" onClick={handleSelect} />
          <PendingButton label={appointmentLabels.declineRequest} icon={X} tone="hover:bg-animeo-error hover:text-white" onClick={() => onPendingAction("Refusé", event)} />
        </div>
      ) : null}

      {isDraggable ? (
        <div
          onPointerDown={handleResizePointerDown}
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 z-10 flex h-3 handheld:hidden cursor-ns-resize items-end justify-center opacity-0 transition group-hover:opacity-100"
        >
          <div className="mb-0.5 h-[3px] w-6 rounded-full bg-current opacity-60" />
        </div>
      ) : null}
    </article>
  );
}

/** « 1/2 » : ce rendez-vous et ses voisins forment une seule visite. */
function VisitBadge({ visit }: { visit: { index: number; count: number } }) {
  return (
    <span aria-hidden="true" className="shrink-0 rounded-full bg-animeo-surface/80 px-1.5 text-[10px] font-black tabular-nums leading-4 text-animeo-dark">
      {visit.index + 1}/{visit.count}
    </span>
  );
}

function PendingButton({ label, icon: ButtonIcon, tone, onClick }: { label: string; icon: typeof Check; tone: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={label.replace(" le rendez-vous", "")}
      aria-label={label}
      onClick={(clickEvent) => { clickEvent.stopPropagation(); onClick(); }}
      className={`flex items-center justify-center rounded-md bg-animeo-surface/85 py-1 text-animeo-warning transition ${tone}`}
    >
      <ButtonIcon aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.75} />
    </button>
  );
}
