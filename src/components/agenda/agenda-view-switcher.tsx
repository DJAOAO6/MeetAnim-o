"use client";

import { Calendar1, CalendarDays, Columns3, LayoutGrid, type LucideIcon } from "lucide-react";

export type AgendaViewMode = "day" | "week" | "month" | "year";

const options: Array<{ id: AgendaViewMode; label: string; icon: LucideIcon }> = [
  { id: "day", label: "Jour", icon: Calendar1 },
  { id: "week", label: "Semaine", icon: Columns3 },
  { id: "month", label: "Mois", icon: CalendarDays },
  { id: "year", label: "Année", icon: LayoutGrid },
];

type AgendaViewSwitcherProps = {
  value: AgendaViewMode;
  onChange: (view: AgendaViewMode) => void;
};

export function AgendaViewSwitcher({ value, onChange }: AgendaViewSwitcherProps) {
  return (
    // Sur téléphone, quatre boutons de 44 px de haut sur la largeur restante
    // (« Affichage » se range à leur droite), répartie selon les libellés.
    // Icône au-dessus du libellé sur téléphone, à côté sur tablette, absente
    // sur ordinateur.
    <div className="flex min-w-0 flex-1 rounded-xl bg-animeo-soft p-1 sm:inline-flex sm:w-fit sm:flex-none" aria-label="Choix de la vue">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={`max-xl:inline-flex max-xl:items-center max-xl:justify-center max-xl:gap-1.5 max-sm:flex-col max-sm:gap-0.5 max-sm:py-1 max-sm:leading-tight min-h-11 flex-auto whitespace-nowrap rounded-lg px-1 text-[13px] sm:flex-none font-extrabold transition sm:min-h-0 sm:px-3.5 sm:py-2 sm:text-sm ${
            value === option.id ? "bg-white text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"
          }`}
        >
          <option.icon aria-hidden="true" className="h-4 w-4 shrink-0 max-sm:h-[18px] max-sm:w-[18px] xl:hidden" strokeWidth={2.25} />
          {option.label}
        </button>
      ))}
    </div>
  );
}
