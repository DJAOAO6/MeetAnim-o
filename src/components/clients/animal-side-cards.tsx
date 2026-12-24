import { Button } from "@/components/ui/button";
import { Bell } from "lucide-react";
import type { Animal } from "@/data/clients";
import { formatFrenchDate } from "@/lib/format";

type AnimalSideCardsProps = {
  animal: Animal;
  onScheduleReminder: () => void;
  /** Faux sans le module Rappels clients (src/lib/modules.ts). */
  showReminder?: boolean;
  /** Deux emplacements selon l'écran (A15) : un identifiant de titre chacun. */
  titleId?: string;
};

/**
 * Le rappel de l'animal, à côté de sa fiche.
 *
 * Une carte « Documents » s'y trouvait aussi (audit 2026-10, FONC-01) : une
 * liste et trois boutons qui ne faisaient rien (« sera ajouté ici »). Les
 * vrais comptes rendus de l'animal ont déjà leur section dans la fiche
 * (DocumentsHistory, animal-record.tsx) : la carte est retirée plutôt que
 * de répéter la même liste.
 */
export function AnimalSideCards({ animal, onScheduleReminder, showReminder = true, titleId = "animal-reminder-title" }: AnimalSideCardsProps) {
  if (!showReminder) return null;
  const [next, ...later] = animal.reminders;
  return (
    <section aria-labelledby={titleId} className="rounded-lg border border-animeo-border bg-white handheld:rounded-xl handheld:border-0">
      <div className="flex items-start gap-3 px-4 py-3">
        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${next ? "bg-animeo-warning-soft text-animeo-warning" : "bg-animeo-bg text-animeo-muted"}`}>
          <Bell aria-hidden="true" className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold text-animeo-dark">Prochain rappel de {animal.name}</h2>
          <p className="mt-0.5 text-sm text-animeo-dark">{next ? `Prévu le ${formatFrenchDate(new Date(`${next.dueDate}T12:00:00`))}` : "Aucun rappel programmé"}</p>
          {next?.note ? <p className="text-sm text-animeo-muted [overflow-wrap:anywhere]">{next.note}</p> : null}
          {later.length > 0 ? <p className="text-sm text-animeo-muted">Et {later.length} autre{later.length > 1 ? "s" : ""} ensuite</p> : null}
        </div>
      </div>
      <div className="border-t border-animeo-border-soft px-4 py-3">
        <Button type="button" variant="secondary" size="sm" onClick={onScheduleReminder} className="w-full max-sm:min-h-11 handheld:min-h-12">
          Programmer un rappel
        </Button>
      </div>
    </section>
  );
}
