"use client";

import { usePresence } from "@/components/ui/use-presence";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Eye, Palette, Rows3, Settings2, type LucideIcon } from "lucide-react";
import { Toggle } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { saveAgendaDisplayAction } from "@/lib/agenda-preferences-actions";
import { MAX_DAY_HOUR, MAX_SLOT_MINUTES, MIN_DAY_HOUR, MIN_SLOT_MINUTES, SLOT_LABELS, SLOT_MINUTES, SLOT_MINUTES_STEP, isSlotMinutes, type AgendaDisplay, type Density } from "@/lib/agenda-display";
import { notify } from "@/lib/notify";
import { filterOptions, kindDotColor, type MonthFilter } from "@/components/agenda/month-calendar-view";
import { PlaceColorsPanel } from "@/components/agenda/place-colors-panel";

type DisplayTab = "show" | "grid" | "colors";
const DISPLAY_TABS: Array<{ id: DisplayTab; label: string; Icon: LucideIcon }> = [
  { id: "show", label: "Afficher", Icon: Eye },
  { id: "grid", label: "Grille", Icon: Rows3 },
  { id: "colors", label: "Couleurs", Icon: Palette },
];

const DENSITY_LABELS: Record<Density, string> = { compact: "Compact", comfortable: "Confortable" };
const HOURS = Array.from({ length: MAX_DAY_HOUR - MIN_DAY_HOUR + 1 }, (_, index) => MIN_DAY_HOUR + index);
const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/**
 * « Affichage » de l'agenda : un bouton qui déplie un panneau sous lui.
 * Trois onglets, une question chacun (retour de Loïc, 2026-12-24 : « on est
 * vite perdu ») : « Afficher » (quels rendez-vous, quels jours, quelles
 * heures), « Grille » (séparations et hauteur), « Couleurs ». Une couleur
 * est enregistrée aussitôt ; le reste s'applique à l'écran, et « Définir
 * comme affichage par défaut » l'enregistre pour le compte.
 *
 * Panneau positionné sous son bouton (et non en couche supérieure ancrée :
 * l'ancrage CSS n'est pas encore pris en charge partout). Échap ou un clic
 * ailleurs le referme et rend le focus au bouton.
 */
/**
 * `filter` : en Jour et Semaine, la légende des couleurs, qui sert de filtre,
 * vit dans ce panneau plutôt que sur une ligne au-dessus de la grille. Un
 * point sur le bouton rappelle qu'un filtre cache des rendez-vous.
 */
/**
 * Le bouton sert dans les quatre vues (demande de Loïc, 2026-12-23).
 * `gridView` : faux en Mois et Année, où « Grille » prévient que ces réglages
 * s'appliquent aux vues Jour et Semaine.
 */
export function AgendaDisplayMenu({ value, onChange, filter, onFilterChange, gridView = true }: { value: AgendaDisplay; onChange: (next: AgendaDisplay) => void; filter?: MonthFilter; onFilterChange?: (next: MonthFilter) => void; gridView?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const panel = usePresence(open);

  return (
    <div ref={wrapperRef} className="relative">
      {/* Réglages d'affichage : icône universelle, seule. Ouvert, le bouton
          reste marqué et son infobulle se tait — elle recouvrirait le panneau. */}
      <IconButton
        ref={buttonRef}
        label="Affichage"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls={panelId}
        tooltipSide="bottom"
        tooltipAlign="end"
        active={open}
        className={open ? "[&>[data-tooltip]]:hidden!" : ""}
      >
        <Settings2 aria-hidden="true" className="h-5 w-5" />
        {filter && filter !== "all" ? <span data-testid="agenda-filter-dot" aria-hidden="true" className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-animeo ring-2 ring-animeo-surface" /> : null}
      </IconButton>

      {panel.mounted ? (
        <div
          data-closing={panel.closing || undefined}
          id={panelId}
          role="group"
          aria-labelledby={titleId}
          className="anim-pop absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(21.75rem,calc(100vw-2rem))] max-h-[max(20rem,calc(100dvh-15rem))] origin-top-right overflow-y-auto overscroll-contain rounded-xl border border-animeo-border bg-white p-4 shadow-menu"
        >
          <p id={titleId} className="text-sm font-black text-animeo-dark">Affichage de l’agenda</p>

          <AgendaDisplaySettings value={value} onChange={onChange} filter={filter} onFilterChange={onFilterChange} gridView={gridView} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Le contenu du panneau : sous le bouton « Affichage » à la souris, dans la
 * feuille « Heures affichées et couleurs » au doigt.
 */
export function AgendaDisplaySettings({ value, onChange, filter, onFilterChange, gridView = true }: { value: AgendaDisplay; onChange: (next: AgendaDisplay) => void; filter?: MonthFilter; onFilterChange?: (next: MonthFilter) => void; gridView?: boolean }) {
  const [tab, setTab] = useState<DisplayTab>("show");
  const [saving, startSaving] = useTransition();
  const panelId = useId();

  function set<K extends keyof AgendaDisplay>(key: K, next: AgendaDisplay[K]) {
    onChange({ ...value, [key]: next });
  }

  function saveAsDefault() {
    startSaving(async () => {
      const result = await saveAgendaDisplayAction(value);
      if (result.ok) notify.success("Affichage enregistré : il sera retrouvé à chaque ouverture de l’agenda.");
      else notify.error(result.error);
    });
  }

  const filterSection = filter && onFilterChange ? (
        // Légende et filtre à la fois, sur tous les écrans (2026-12-23).
        <div className="mt-4">
          <p id={`${panelId}-types`} className="mb-2 text-xs font-extrabold text-animeo-muted">Rendez-vous affichés</p>
          <div role="group" aria-labelledby={`${panelId}-types`} className="flex flex-wrap gap-1.5">
            {filterOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={filter === option.id}
                onClick={() => onFilterChange(option.id)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-xs handheld:min-h-11 handheld:px-4 handheld:text-sm font-extrabold transition ${filter === option.id ? "border-animeo bg-animeo text-white" : "border-animeo-border bg-white text-animeo-dark"}`}
              >
                {option.id === "all" ? null : <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${filter === option.id ? "bg-white" : kindDotColor[option.id]}`} />}
                {option.label}
              </button>
            ))}
          </div>
        </div>
      ) : null;

  return (
    <div className="handheld:[&>:first-child]:mt-0">
      <div
        role="tablist"
        aria-label="Affichage de l’agenda"
        className="mt-4 flex gap-1 rounded-xl bg-animeo-bg p-1"
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          const index = DISPLAY_TABS.findIndex(({ id }) => id === tab) + (event.key === "ArrowRight" ? 1 : -1);
          const next = DISPLAY_TABS[(index + DISPLAY_TABS.length) % DISPLAY_TABS.length].id;
          setTab(next);
          document.getElementById(`${panelId}-${next}-tab`)?.focus();
        }}
      >
        {DISPLAY_TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            id={`${panelId}-${id}-tab`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`${panelId}-tabpanel`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
            className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-1.5 text-sm font-semibold transition ${tab === id ? "bg-white text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"}`}
          >
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {label}
          </button>
        ))}
      </div>

      <div id={`${panelId}-tabpanel`} role="tabpanel" aria-labelledby={`${panelId}-${tab}-tab`}>
      {tab === "colors" ? <PlaceColorsPanel /> : (
      <>
      {tab === "show" ? (
        <>
          {filterSection}
          <fieldset className="mt-4">
            <legend className="mb-2 text-xs font-extrabold text-animeo-muted">Heures visibles</legend>
            <div className="flex items-center gap-2">
              <HourSelect label="Début" value={value.dayStart} hours={HOURS.filter((hour) => hour < value.dayEnd)} onChange={(next) => set("dayStart", next)} />
              <span aria-hidden="true" className="text-animeo-muted">→</span>
              <HourSelect label="Fin" value={value.dayEnd} hours={HOURS.filter((hour) => hour > value.dayStart)} onChange={(next) => set("dayEnd", next)} />
            </div>
          </fieldset>
          <div className="mt-4 space-y-2">
            <SwitchRow label="Afficher le samedi" checked={value.showSaturday} onChange={(next) => set("showSaturday", next)} />
            <SwitchRow label="Afficher le dimanche" checked={value.showSunday} onChange={(next) => set("showSunday", next)} />
            <SwitchRow label="Afficher les zones fermées" checked={value.showClosedZones} onChange={(next) => set("showClosedZones", next)} />
          </div>
        </>
      ) : (
        <>
          <Segmented
            label="Une ligne toutes les"
            options={SLOT_MINUTES.map((minutes) => ({ value: minutes as number, label: SLOT_LABELS[minutes] }))}
            value={value.slotMinutes}
            onChange={(next) => set("slotMinutes", next)}
          />
          <CustomInterval value={value.slotMinutes} onChange={(next) => set("slotMinutes", next)} />
          <Segmented
            label="Hauteur des cases"
            options={(["compact", "comfortable"] as const).map((density) => ({ value: density, label: DENSITY_LABELS[density] }))}
            value={value.density}
            onChange={(next) => set("density", next)}
          />
        </>
      )}

      {gridView ? null : <p className="mt-4 text-xs text-animeo-muted">Ces réglages s’appliquent aux vues Jour et Semaine.</p>}
      <Button type="button" variant="secondary" onClick={saveAsDefault} disabled={saving} className="mt-4 w-full">
        {saving ? "Enregistrement…" : "Définir comme affichage par défaut"}
      </Button>
      </>
      )}
      </div>
    </div>
  );
}

/** Un intervalle à soi, tapé en minutes. Une saisie en cours ou impossible reste dans le champ sans changer la grille. */
function CustomInterval({ value, onChange }: { value: number; onChange: (next: number) => void }) {
  const inputId = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const invalid = typed !== null && typed !== "" && !isSlotMinutes(Number(typed));
  return (
    <div className="mt-2">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <label htmlFor={inputId} className="text-sm font-bold text-animeo-dark">Autre durée</label>
        <span className="relative w-28 shrink-0">
          <input
            id={inputId}
            type="number"
            inputMode="numeric"
            min={MIN_SLOT_MINUTES}
            max={MAX_SLOT_MINUTES}
            step={SLOT_MINUTES_STEP}
            aria-invalid={invalid || undefined}
            aria-describedby={`${inputId}-aide`}
            value={typed ?? String(value)}
            onChange={(event) => {
              setTyped(event.target.value);
              if (isSlotMinutes(Number(event.target.value))) onChange(Number(event.target.value));
            }}
            onBlur={() => setTyped(null)}
            className={`h-11 w-full rounded-xl border bg-white pl-3 pr-11 text-sm font-bold text-animeo-dark outline-none focus:border-animeo ${invalid ? "border-animeo-danger" : "border-animeo-border"}`}
          />
          <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-animeo-muted">min</span>
        </span>
      </div>
      <p id={`${inputId}-aide`} className={`text-xs ${invalid ? "text-animeo-danger" : "text-animeo-muted"}`}>De {MIN_SLOT_MINUTES} min à 2 h, par pas de {SLOT_MINUTES_STEP} min.</p>
    </div>
  );
}

/** Choix exclusif en boutons côte à côte ; la valeur active est pleine. */
function Segmented<T extends string | number>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  const labelId = useId();
  return (
    <div className="mt-4">
      <p id={labelId} className="mb-2 text-xs font-extrabold text-animeo-muted">{label}</p>
      <div role="group" aria-labelledby={labelId} className="flex gap-1 rounded-xl bg-animeo-bg p-1">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={String(option.value)}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={`min-h-11 flex-1 whitespace-nowrap rounded-lg px-1.5 text-xs font-extrabold transition ${active ? "bg-animeo text-white shadow-sm" : "text-animeo-dark hover:bg-white"}`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function HourSelect({ label, value, hours, onChange }: { label: string; value: number; hours: number[]; onChange: (next: number) => void }) {
  return (
    <select
      aria-label={`${label} des horaires visibles`}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      className="h-11 flex-1 rounded-xl border border-animeo-border bg-white px-3 text-sm font-bold text-animeo-dark outline-none focus:border-animeo"
    >
      {hours.map((hour) => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
    </select>
  );
}

function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  const labelId = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <span id={labelId} className="text-sm font-bold text-animeo-dark">{label}</span>
      <Toggle compact checked={checked} onChange={onChange} label={checked ? "Oui" : "Non"} labelledBy={labelId} />
    </div>
  );
}
