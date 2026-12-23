"use client";

import { usePresence } from "@/components/ui/use-presence";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Settings2 } from "lucide-react";
import { Toggle } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { saveAgendaDisplayAction } from "@/lib/agenda-preferences-actions";
import { MAX_DAY_HOUR, MIN_DAY_HOUR, SLOT_LABELS, SLOT_MINUTES, type AgendaDisplay, type Density } from "@/lib/agenda-display";
import { notify } from "@/lib/notify";
import { filterOptions, kindDotColor, type MonthFilter } from "@/components/agenda/month-calendar-view";
import { PlaceColorsPanel } from "@/components/agenda/place-colors-panel";

type DisplayTab = "colors" | "grid";
const DISPLAY_TABS: Array<{ id: DisplayTab; label: string }> = [{ id: "colors", label: "Couleurs" }, { id: "grid", label: "Grille" }];

const DENSITY_LABELS: Record<Density, string> = { compact: "Compact", comfortable: "Confortable" };
const HOURS = Array.from({ length: MAX_DAY_HOUR - MIN_DAY_HOUR + 1 }, (_, index) => MIN_DAY_HOUR + index);
const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/**
 * « Affichage » de l'agenda : un bouton qui déplie un panneau sous lui.
 * Deux onglets (maquette validée le 2026-12-21). « Couleurs » : chaque choix
 * est enregistré aussitôt. « Grille » : chaque réglage s'applique à l'écran,
 * et « Définir comme affichage par défaut » l'enregistre pour le compte.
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
 * `unavailable` : vues Mois et Année, que ces réglages ne touchent pas. Le
 * bouton reste à sa place, grisé, plutôt que de disparaître — sa disparition
 * faisait glisser toute la barre à chaque changement de vue.
 */
export function AgendaDisplayMenu({ value, onChange, filter, onFilterChange, unavailable = false }: { value: AgendaDisplay; onChange: (next: AgendaDisplay) => void; filter?: MonthFilter; onFilterChange?: (next: MonthFilter) => void; unavailable?: boolean }) {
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

  const panel = usePresence(open && !unavailable);

  return (
    <div ref={wrapperRef} className="relative">
      {/* Réglages d'affichage : icône universelle, seule. Ouvert, le bouton
          reste marqué et son infobulle se tait — elle recouvrirait le panneau. */}
      <IconButton
        ref={buttonRef}
        label="Affichage"
        tooltip={unavailable ? "Affichage — réglages des vues Jour et Semaine" : undefined}
        disabled={unavailable}
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls={panelId}
        tooltipSide="bottom"
        tooltipAlign="end"
        active={open}
        className={open ? "[&>[data-tooltip]]:hidden!" : ""}
      >
        <Settings2 aria-hidden="true" className="h-5 w-5" />
        {filter && filter !== "all" && !unavailable ? <span data-testid="agenda-filter-dot" aria-hidden="true" className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-animeo ring-2 ring-animeo-surface" /> : null}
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

          <AgendaDisplaySettings value={value} onChange={onChange} filter={filter} onFilterChange={onFilterChange} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Le contenu du panneau : sous le bouton « Affichage » à la souris, dans la
 * feuille « Heures affichées et couleurs » au doigt.
 */
export function AgendaDisplaySettings({ value, onChange, filter, onFilterChange }: { value: AgendaDisplay; onChange: (next: AgendaDisplay) => void; filter?: MonthFilter; onFilterChange?: (next: MonthFilter) => void }) {
  const [tab, setTab] = useState<DisplayTab>("colors");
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

  return (
    <div className="handheld:[&>:first-child]:mt-0">
      {filter && onFilterChange ? (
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
      ) : null}

      <div
        role="tablist"
        aria-label="Affichage de l’agenda"
        className="mt-4 flex gap-1 rounded-xl bg-animeo-bg p-1"
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          const next: DisplayTab = tab === "colors" ? "grid" : "colors";
          setTab(next);
          document.getElementById(`${panelId}-${next}-tab`)?.focus();
        }}
      >
        {DISPLAY_TABS.map(({ id, label }) => (
          <button
            key={id}
            id={`${panelId}-${id}-tab`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`${panelId}-tabpanel`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
            className={`min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold transition ${tab === id ? "bg-white text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div id={`${panelId}-tabpanel`} role="tabpanel" aria-labelledby={`${panelId}-${tab}-tab`}>
      {tab === "colors" ? <PlaceColorsPanel /> : (
      <>
      <Segmented
        label="Intervalle de temps"
        options={SLOT_MINUTES.map((minutes) => ({ value: minutes, label: SLOT_LABELS[minutes] }))}
        value={value.slotMinutes}
        onChange={(next) => set("slotMinutes", next)}
      />
      <Segmented
        label="Densité d’affichage"
        options={(["compact", "comfortable"] as const).map((density) => ({ value: density, label: DENSITY_LABELS[density] }))}
        value={value.density}
        onChange={(next) => set("density", next)}
      />

      <fieldset className="mt-4">
        <legend className="mb-2 text-xs font-extrabold text-animeo-muted">Horaires visibles</legend>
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

      <Button type="button" variant="secondary" onClick={saveAsDefault} disabled={saving} className="mt-4 w-full">
        {saving ? "Enregistrement…" : "Définir comme affichage par défaut"}
      </Button>
      </>
      )}
      </div>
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
