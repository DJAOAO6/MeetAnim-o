import { Check } from "lucide-react";

export const BOOKING_STEPS = ["Consultation", "Date et heure", "Vous et votre animal", "Vérifier et envoyer"] as const;

/**
 * Les quatre étapes de la demande (lot 4, A27) : numérotées, chacune marquée
 * « Complète » une fois faite, avec le rappel du choix et « Modifier » pour y
 * revenir sans tout recommencer. Sur téléphone : « Étape 2 sur 4 », une
 * barre, puis les étapes complètes en lignes fines.
 *
 * `done` : le rappel de chaque étape déjà faite, dans l'ordre (étape 1 en
 * premier). `onEdit` reçoit le numéro de l'étape à rouvrir.
 */
export function BookingProgress({ current, done = [], onEdit }: { current: number; done?: string[]; onEdit?: (step: number) => void }) {
  const percent = ((current - 1) / (BOOKING_STEPS.length - 1)) * 100;
  // À la dernière étape, le récapitulatif reprend tout, avec ses « Modifier ».
  const completed = current >= BOOKING_STEPS.length ? [] : done.slice(0, current - 1);

  return (
    <nav aria-label="Étapes de la demande" className="mb-5 @min-[40rem]/page:mb-6">
      {/* Téléphone */}
      <div className="@min-[40rem]/page:hidden">
        <div className="mb-2 flex items-center justify-between text-xs font-semibold text-animeo-muted">
          <span>Étape {current} sur {BOOKING_STEPS.length}</span>
          <span className="text-animeo-dark">{BOOKING_STEPS[current - 1]}</span>
        </div>
        <div role="progressbar" aria-valuenow={current} aria-valuemin={1} aria-valuemax={BOOKING_STEPS.length} aria-label={`Étape ${current} sur ${BOOKING_STEPS.length} : ${BOOKING_STEPS[current - 1]}`} className="h-1.5 rounded-full bg-animeo-border">
          <div className="h-full origin-left rounded-full bg-animeo transition-transform duration-[280ms] ease-out" style={{ transform: `scaleX(${Math.max(percent, 4) / 100})` }} />
        </div>
      </div>

      {/* Ordinateur et tablette */}
      <ol className="hidden items-center gap-6 @min-[40rem]/page:flex">
        {BOOKING_STEPS.map((step, index) => {
          const number = index + 1;
          const isDone = number < current;
          const isCurrent = number === current;
          return (
            <li key={step} aria-current={isCurrent ? "step" : undefined} className={`flex items-center gap-2 text-sm ${isCurrent ? "font-semibold text-animeo-dark" : isDone ? "text-animeo-dark" : "text-animeo-muted"}`}>
              <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${isDone ? "bg-animeo-positive-soft text-animeo-positive" : isCurrent ? "bg-animeo text-white" : "border border-animeo-border-strong bg-white"}`}>
                {isDone ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : number}
              </span>
              {step}
              <span className="sr-only">{isDone ? " — complète" : isCurrent ? " — en cours" : " — à compléter"}</span>
            </li>
          );
        })}
      </ol>

      {/* Les étapes déjà faites : ce qui a été choisi, et de quoi y revenir. */}
      {completed.length ? (
        <ul className="mt-3 space-y-2">
          {completed.map((summary, index) => (
            <li key={BOOKING_STEPS[index]} className="flex items-center gap-3 rounded-lg border border-animeo-border bg-white px-3 py-2 @min-[40rem]/page:px-4">
              <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-animeo-positive-soft text-animeo-positive"><Check className="h-3.5 w-3.5" strokeWidth={2.5} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-animeo-muted">{index + 1} · {BOOKING_STEPS[index]} <span className="ml-1 rounded-full bg-animeo-positive-soft px-1.5 py-px font-semibold text-animeo-positive">Complète</span></span>
                <span className="block truncate text-sm font-semibold text-animeo-dark">{summary}</span>
              </span>
              {onEdit ? (
                <button type="button" onClick={() => onEdit(index + 1)} aria-label={`Modifier : ${BOOKING_STEPS[index]}`} className="min-h-11 shrink-0 rounded-md px-2 text-sm font-semibold text-animeo underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-animeo-dark">
                  Modifier
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </nav>
  );
}
