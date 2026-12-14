"use client";

import { CircleHelp } from "lucide-react";
import { useId, useState } from "react";
import { filterOptions, kindDotColor, type MonthFilter } from "@/components/agenda/month-calendar-view";
import { tooltipBubbleClassName } from "@/components/ui/tooltip";

type AgendaFilterBarProps = {
  value: MonthFilter;
  onChange: (value: MonthFilter) => void;
  /** Lignes d'aide, derrière l'icône « ? » (vide : pas d'icône). */
  help?: string[];
};

/**
 * Légende de l'agenda, qui sert aussi de filtre : un clic sur un type n'affiche
 * que lui, un second clic revient à tout afficher. « Fermé » n'est qu'une
 * légende — les zones fermées se règlent dans « Affichage ».
 */
export function AgendaFilterBar({ value, onChange, help = [] }: AgendaFilterBarProps) {
  const tooltipId = useId();
  // Échap referme l'aide sans avoir à déplacer la souris (WCAG 1.4.13).
  const [helpDismissed, setHelpDismissed] = useState(false);
  const chips = filterOptions.filter((option): option is { id: Exclude<MonthFilter, "all">; label: string } => option.id !== "all");

  return (
    <div className="flex items-center gap-2 sm:flex-wrap">
      {/* Téléphone : une seule rangée qui défile, plutôt que trois lignes de
          pastilles au-dessus de la grille. L'aide reste hors de la rangée,
          sa bulle n'y serait pas coupée. */}
      <div role="group" aria-label="Légende et filtre des rendez-vous" className="-my-1 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-1 [scrollbar-width:none] sm:my-0 sm:flex-initial sm:flex-wrap sm:gap-1 sm:overflow-visible sm:py-0">
        {chips.map((option) => {
          const active = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              title={active ? "Afficher tous les types" : `N’afficher que : ${option.label}`}
              onClick={() => onChange(active ? "all" : option.id)}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition sm:min-h-8 sm:px-2.5 ${
                active ? "border-animeo bg-animeo text-white" : "border-transparent bg-animeo-bg text-animeo-dark hover:border-animeo-border sm:bg-transparent"
              }`}
            >
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${active ? "bg-white" : kindDotColor[option.id]}`} />
              {option.label}
            </button>
          );
        })}
        <span className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-animeo-bg px-3 text-xs font-medium text-animeo-muted sm:min-h-8 sm:bg-transparent sm:px-2.5">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-animeo-subtle" />
          Fermé
        </span>
      </div>

      {help.length ? (
        <span
          className="group relative inline-flex shrink-0"
          onKeyDown={(event) => { if (event.key === "Escape") setHelpDismissed(true); }}
          onPointerLeave={() => setHelpDismissed(false)}
          onBlur={() => setHelpDismissed(false)}
        >
          <button
            type="button"
            aria-label="Aide sur l’agenda"
            aria-describedby={tooltipId}
            className="flex h-11 w-11 items-center justify-center rounded-lg sm:h-8 sm:w-8 text-animeo-muted transition hover:bg-animeo-bg hover:text-animeo-dark focus-visible:outline-2 focus-visible:outline-animeo"
          >
            <CircleHelp aria-hidden="true" className="h-[18px] w-[18px]" />
          </button>
          <span
            id={tooltipId}
            role="tooltip"
            className={`pointer-events-none invisible absolute right-0 top-[calc(100%+0.375rem)] z-50 w-72 max-w-[calc(100vw-2rem)] ${tooltipBubbleClassName} leading-5 opacity-0 transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 ${helpDismissed ? "!invisible !opacity-0" : ""}`}
          >
            {help.map((line) => <span key={line} className="block">{line}</span>)}
          </span>
        </span>
      ) : null}
    </div>
  );
}
