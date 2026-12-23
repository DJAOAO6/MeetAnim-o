"use client";

import { filterOptions, kindDotColor, type MonthFilter } from "@/components/agenda/month-calendar-view";

type AgendaFilterBarProps = {
  value: MonthFilter;
  onChange: (value: MonthFilter) => void;
};

/**
 * Légende de l'agenda, qui sert aussi de filtre : un clic sur un type n'affiche
 * que lui, un second clic revient à tout afficher. « Fermé » n'est qu'une
 * légende — les zones fermées se règlent dans « Affichage ».
 */
export function AgendaFilterBar({ value, onChange }: AgendaFilterBarProps) {
  const chips = filterOptions.filter((option): option is { id: Exclude<MonthFilter, "all">; label: string } => option.id !== "all");

  return (
    <div className="flex items-center gap-2 sm:flex-wrap">
      {/* Téléphone : une seule rangée qui défile, plutôt que trois lignes de
          pastilles au-dessus de la grille. */}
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

    </div>
  );
}
