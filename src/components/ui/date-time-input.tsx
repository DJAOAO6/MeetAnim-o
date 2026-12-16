"use client";

import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { OverlayPortal } from "@/components/ui/overlay-portal";
import { addMonths, getMonthGridDays, parseDateIdToLocalNoon, toLocalDateId } from "@/lib/booking-validation";

/**
 * Champs date et heure aux couleurs du logiciel (chantier 9, décembre 2026,
 * demande de Loïc : « met ces menus en mode design du logiciel »).
 *
 * Le champ reste un vrai <input type="date|time"> : on tape la date au
 * clavier comme avant, les formulaires et les tests le remplissent pareil,
 * et `onChange(event.target.value)` ne change pas chez les appelants. Seul le
 * menu du navigateur (calendrier bleu, colonnes d'heures grises) est
 * remplacé : son bouton est masqué (globals.css, `.native-picker-hidden`) et
 * un bouton à droite ouvre notre calendrier ou notre liste d'heures. Un choix
 * passe par l'événement `input` natif, donc par le même `onChange`.
 */

type NativeProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

const POPOVER_GAP = 6;

/**
 * Le champ est désormais enveloppé (pour porter le bouton) : les classes qui
 * le placent dans sa ligne (largeur, flex, grille) passent à l'enveloppe, le
 * champ remplit l'enveloppe. Rien ne bouge chez les appelants.
 */
const LAYOUT_CLASS = /^(?:[a-z0-9-]+:)*(?:w-|min-w-|max-w-|flex-|basis-|grow|shrink|col-|row-|self-|order-|justify-self-|m[trblxy]?-|-m[trblxy]?-)/;

function splitClasses(className: string): { wrapper: string; input: string } {
  const wrapper: string[] = [];
  const input: string[] = [];
  for (const name of className.split(/\s+/).filter(Boolean)) (LAYOUT_CLASS.test(name) ? wrapper : input).push(name);
  return { wrapper: wrapper.join(" "), input: input.join(" ") };
}

/** Écrit une valeur comme si on l'avait tapée : React reçoit son onChange habituel. */
function setNativeValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Position fixe sous le champ, ou au-dessus s'il n'y a pas la place ; jamais hors de l'écran. */
function usePopoverPosition(open: boolean, anchorRef: React.RefObject<HTMLElement | null>, panelRef: React.RefObject<HTMLElement | null>) {
  const [style, setStyle] = useState<React.CSSProperties>({ visibility: "hidden" });

  const place = useCallback(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const rect = anchor.getBoundingClientRect();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const below = window.innerHeight - rect.bottom - POPOVER_GAP;
    const top = below >= height || below >= rect.top ? rect.bottom + POPOVER_GAP : rect.top - POPOVER_GAP - height;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    setStyle({ top: Math.max(8, top), left });
  }, [anchorRef, panelRef]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("resize", place);
    // Un défilement de la fenêtre ou d'une modale : le menu suit son champ.
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  return style;
}

type PickerShellProps = {
  icon: ReactNode;
  label: string;
  type: "date" | "time";
  inputProps: NativeProps;
  inputRef: React.RefObject<HTMLInputElement | null>;
  open: boolean;
  setOpen: (open: boolean) => void;
  panel: ReactNode;
  panelLabel: string;
};

function PickerShell({ icon, label, type, inputProps, inputRef, open, setOpen, panel, panelLabel }: PickerShellProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const style = usePopoverPosition(open, wrapperRef, panelRef);
  const { className = "", disabled, readOnly } = inputProps;
  const classes = splitClasses(className);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    }
    // Phase de capture : Échap ferme le menu, pas la fenêtre qui le contient.
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      setOpen(false);
      inputRef.current?.focus();
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    // Le focus entre dans le menu, sur le choix en cours.
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel && !panel.contains(document.activeElement)) panel.querySelector<HTMLElement>("[aria-selected='true'], [tabindex='0']")?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, setOpen, inputRef]);

  return (
    <div ref={wrapperRef} className={`relative ${classes.wrapper}`}>
      <input {...inputProps} ref={inputRef} type={type} className={`native-picker-hidden w-full pr-11 ${classes.input}`} />
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        disabled={disabled || readOnly}
        onClick={() => setOpen(!open)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-animeo-muted outline-none transition-colors hover:text-animeo-dark focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-animeo disabled:cursor-not-allowed disabled:opacity-50"
      >
        {icon}
      </button>
      {open ? (
        <OverlayPortal>
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={panelLabel}
            style={style}
            className="anim-pop fixed z-[95] rounded-2xl border border-animeo-border bg-animeo-surface p-3 text-animeo-dark shadow-menu"
          >
            {panel}
          </div>
        </OverlayPortal>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Date                                                                */
/* ------------------------------------------------------------------ */

const WEEKDAYS = ["lu", "ma", "me", "je", "ve", "sa", "di"];

function monthTitle(monthId: string): string {
  const label = parseDateIdToLocalNoon(`${monthId}-01`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return label.charAt(0).toLocaleUpperCase("fr-FR") + label.slice(1);
}

function isDateId(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function DatePanel({ value, min, max, onPick }: { value: string; min?: string; max?: string; onPick: (dateId: string) => void }) {
  const today = toLocalDateId(new Date());
  const start = isDateId(value) ? value : today;
  const [monthId, setMonthId] = useState(start.slice(0, 7));
  const [focused, setFocused] = useState(start);
  const gridRef = useRef<HTMLDivElement>(null);
  const { leadingBlanks, dateIds } = getMonthGridDays(monthId);

  const allowed = useCallback((dateId: string) => (!min || dateId >= min) && (!max || dateId <= max), [min, max]);

  // Le jour qui a le focus suit le clavier, et l'entrée se fait sur lui.
  useEffect(() => {
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus();
  }, [focused, monthId]);

  function move(days: number) {
    const date = parseDateIdToLocalNoon(focused);
    date.setDate(date.getDate() + days);
    const next = toLocalDateId(date);
    setFocused(next);
    setMonthId(next.slice(0, 7));
  }

  function changeMonth(delta: number) {
    const next = addMonths(monthId, delta);
    setMonthId(next);
    const day = Math.min(Number(focused.slice(-2)), getMonthGridDays(next).dateIds.length);
    setFocused(`${next}-${String(day).padStart(2, "0")}`);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, dateId: string) {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (event.key in moves) {
      event.preventDefault();
      move(moves[event.key]);
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      changeMonth(event.key === "PageUp" ? -1 : 1);
    } else if ((event.key === "Enter" || event.key === " ") && allowed(dateId)) {
      event.preventDefault();
      onPick(dateId);
    }
  }

  const cells: (string | null)[] = [...Array.from({ length: leadingBlanks }, () => null), ...dateIds];

  return (
    <div className="w-[17rem]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <button type="button" aria-label="Mois précédent" onClick={() => changeMonth(-1)} className="flex h-8 w-8 items-center justify-center rounded-lg text-animeo-muted outline-none transition-colors hover:bg-animeo-soft hover:text-animeo-dark focus-visible:ring-2 focus-visible:ring-animeo">
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        </button>
        <p aria-live="polite" className="text-sm font-semibold">{monthTitle(monthId)}</p>
        <button type="button" aria-label="Mois suivant" onClick={() => changeMonth(1)} className="flex h-8 w-8 items-center justify-center rounded-lg text-animeo-muted outline-none transition-colors hover:bg-animeo-soft hover:text-animeo-dark focus-visible:ring-2 focus-visible:ring-animeo">
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      <div aria-hidden="true" className="mb-1 grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wide text-animeo-muted">
        {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
      </div>
      <div ref={gridRef} role="grid" aria-label={monthTitle(monthId)} className="grid grid-cols-7 gap-0.5">
        {cells.map((dateId, index) => {
          if (!dateId) return <span key={`blank-${index}`} />;
          const selected = dateId === value;
          const isToday = dateId === today;
          const enabled = allowed(dateId);
          const label = parseDateIdToLocalNoon(dateId).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
          return (
            <button
              key={dateId}
              type="button"
              role="gridcell"
              data-date={dateId}
              tabIndex={dateId === focused ? 0 : -1}
              aria-selected={selected}
              aria-disabled={!enabled}
              aria-current={isToday ? "date" : undefined}
              aria-label={label}
              onClick={() => { if (enabled) onPick(dateId); }}
              onKeyDown={(event) => handleKeyDown(event, dateId)}
              className={`flex h-9 items-center justify-center rounded-lg border text-sm tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-animeo focus-visible:ring-offset-1 ${
                selected
                  ? "border-animeo bg-animeo font-semibold text-white"
                  : !enabled
                    ? "cursor-not-allowed border-transparent text-animeo-muted opacity-45"
                    : isToday
                      ? "border-animeo/50 font-semibold text-animeo hover:bg-animeo-soft"
                      : "border-transparent hover:bg-animeo-soft"
              }`}
            >
              {Number(dateId.slice(-2))}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between border-t border-animeo-border pt-2">
        <button type="button" onClick={() => onPick("")} className="rounded-lg px-2 py-1 text-sm font-semibold text-animeo-muted outline-none transition-colors hover:bg-animeo-soft hover:text-animeo-dark focus-visible:ring-2 focus-visible:ring-animeo">
          Effacer
        </button>
        <button type="button" disabled={!allowed(today)} onClick={() => onPick(today)} className="rounded-lg px-2 py-1 text-sm font-semibold text-animeo outline-none transition-colors hover:bg-animeo-soft focus-visible:ring-2 focus-visible:ring-animeo disabled:opacity-45">
          Aujourd’hui
        </button>
      </div>
    </div>
  );
}

export const DateInput = forwardRef<HTMLInputElement, NativeProps>(function DateInput(props, ref) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);
  function pick(dateId: string) {
    const input = inputRef.current;
    if (input) setNativeValue(input, dateId);
    setOpen(false);
    input?.focus();
  }
  return (
    <PickerShell
      type="date"
      icon={<CalendarDays aria-hidden="true" className="h-4 w-4" />}
      label="Ouvrir le calendrier"
      panelLabel="Calendrier"
      inputProps={props}
      inputRef={inputRef}
      open={open}
      setOpen={setOpen}
      panel={<DatePanel value={String(props.value ?? "")} min={isDateId(props.min) ? props.min : undefined} max={isDateId(props.max) ? props.max : undefined} onPick={pick} />}
    />
  );
});

/* ------------------------------------------------------------------ */
/* Heure                                                               */
/* ------------------------------------------------------------------ */

const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, "0"));

function TimeColumn({ label, items, value, onPick }: { label: string; items: string[]; value: string; onPick: (item: string) => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  // À l'ouverture, la valeur choisie est au milieu de la colonne (sans animation).
  useLayoutEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLElement>("[aria-selected='true']");
    if (list && current) list.scrollTop = current.offsetTop - list.clientHeight / 2 + current.offsetHeight / 2;
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const delta = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>("button");
    buttons?.[Math.min(Math.max(index + delta, 0), items.length - 1)]?.focus();
  }

  return (
    <div className="flex flex-col">
      <p className="mb-1 text-center text-[11px] font-semibold uppercase tracking-wide text-animeo-muted">{label}</p>
      <div ref={listRef} role="listbox" aria-label={label} className="h-56 w-16 overflow-y-auto overscroll-contain pr-1">
        {items.map((item, index) => {
          const selected = item === value;
          return (
            <button
              key={item}
              type="button"
              role="option"
              aria-selected={selected}
              tabIndex={selected || (!value && index === 0) ? 0 : -1}
              onClick={() => onPick(item)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={`flex h-8 w-full items-center justify-center rounded-lg text-sm tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-animeo ${
                selected ? "bg-animeo font-semibold text-white" : "hover:bg-animeo-soft"
              }`}
            >
              {item}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TimePanel({ value, onPick }: { value: string; onPick: (time: string, done: boolean) => void }) {
  const [hour, setHour] = useState(/^\d{2}:\d{2}/.test(value) ? value.slice(0, 2) : "");
  const minute = /^\d{2}:\d{2}/.test(value) ? value.slice(3, 5) : "";
  // Minutes hors du pas de 5 (saisies au clavier, 09:07) : affichées quand même.
  const minutes = minute && !MINUTES.includes(minute) ? [...MINUTES, minute].sort() : MINUTES;

  return (
    <div className="flex gap-2">
      <TimeColumn
        label="Heure"
        items={HOURS}
        value={hour}
        onPick={(next) => {
          setHour(next);
          // Choisir l'heure garde les minutes déjà là (ou 00) ; le menu reste
          // ouvert pour régler les minutes.
          onPick(`${next}:${minute || "00"}`, false);
        }}
      />
      <TimeColumn label="Min" items={minutes} value={minute} onPick={(next) => onPick(`${hour || "09"}:${next}`, true)} />
    </div>
  );
}

export const TimeInput = forwardRef<HTMLInputElement, NativeProps>(function TimeInput(props, ref) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);
  function pick(time: string, done: boolean) {
    const input = inputRef.current;
    if (input) setNativeValue(input, time);
    if (!done) return;
    setOpen(false);
    input?.focus();
  }
  return (
    <PickerShell
      type="time"
      icon={<Clock aria-hidden="true" className="h-4 w-4" />}
      label="Ouvrir la liste des horaires"
      panelLabel="Heures"
      inputProps={props}
      inputRef={inputRef}
      open={open}
      setOpen={setOpen}
      panel={<TimePanel value={String(props.value ?? "")} onPick={pick} />}
    />
  );
});
