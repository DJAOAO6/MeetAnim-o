import type { ReactNode, Ref } from "react";
import { Button } from "@/components/ui/button";

export const bookingInputClassName = "h-12 w-full rounded-lg border border-animeo-border bg-white px-3.5 text-base text-animeo-text outline-none transition placeholder:text-animeo-muted focus:border-animeo focus:ring-3 focus:ring-animeo/15";
export const bookingTextareaClassName = `${bookingInputClassName} h-auto min-h-28 resize-y py-3`;
export const bookingErrorInputClassName = "border-animeo-danger-border focus:border-animeo-danger focus:ring-animeo-danger/15";

/**
 * Identifiant de la description (indice ou erreur) associée au champ `id`,
 * à passer en aria-describedby sur le contrôle réel rendu dans `children`.
 * BookingField ne peut pas l'injecter automatiquement (children est
 * opaque — simple <input>, ou composant composite comme BreedCombobox) :
 * chaque site d'appel doit donc le calculer avec cette même fonction et le
 * poser lui-même sur son contrôle, avec le même `id`.
 */
export function bookingFieldDescribedBy(id: string, options: { hasHint?: boolean; hasError?: boolean }): string | undefined {
  if (options.hasError) return `${id}-error`;
  if (options.hasHint) return `${id}-hint`;
  return undefined;
}

export function BookingField({ id, label, required, hint, error, children }: { id: string; label: string; required?: boolean; hint?: string; error?: string | null; children: ReactNode }) {
  // Lot 4 (A27) : l'erreur s'affiche sous le champ qu'elle concerne, là où
  // l'œil revient après la saisie, plutôt qu'à droite de l'intitulé.
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-animeo-dark">
        {label}
        {required ? <span className="ml-1 text-animeo-danger" aria-hidden="true">*</span> : null}
      </label>
      {children}
      {error ? (
        <span id={`${id}-error`} className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-animeo-danger">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 shrink-0"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>
          {error}
        </span>
      ) : null}
      {hint && !error ? <span id={`${id}-hint`} className="mt-1.5 block text-xs text-animeo-muted">{hint}</span> : null}
    </div>
  );
}

/**
 * Barre d'actions d'une étape. Elle reste collée au bas de l'écran tant que
 * l'étape est affichée (`sticky`), à toutes les tailles depuis le lot 4 :
 * « Continuer » ne se cherche jamais en bas de page, et aucun défilement
 * automatique n'est nécessaire pour l'atteindre.
 *
 * `ref` se pose sur la barre elle-même, jamais sur une enveloppe : collée,
 * elle ne peut se déplacer qu'à l'intérieur de son parent, et une enveloppe
 * à sa taille exacte la figeait — c'était le cas jusqu'en décembre 2026.
 *
 * `summary` : rappel du choix en cours, à gauche du bouton sur téléphone
 * (« Ostéopathie canine — Cabinet · 1 h · 60 € »).
 */
export function BookingActions({ ref, onBack, nextLabel = "Continuer", nextDisabled = false, loading = false, summary, pulseKey }: { ref?: Ref<HTMLDivElement>; onBack?: () => void; nextLabel?: string; nextDisabled?: boolean; loading?: boolean; summary?: ReactNode; /** Change de valeur quand une action vient d'être faite : « Continuer » s'entoure d'un halo. */ pulseKey?: string | null }) {
  return (
    <div ref={ref} className="sticky bottom-0 z-10 -mx-4 mt-7 flex scroll-mt-6 items-center gap-3 border-t border-animeo-border bg-white/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur sm:-mx-8 sm:justify-between sm:px-8 sm:pb-3">
      {summary ? <div className="min-w-0 flex-[3] sm:hidden">{summary}</div> : null}
      {onBack ? <Button type="button" variant="secondary" onClick={onBack} disabled={loading} className="flex-1 touch-manipulation sm:flex-none">Retour</Button> : <span className="hidden sm:block" />}
      <span key={pulseKey ?? "calme"} data-testid="booking-next" className={`flex flex-[2] sm:flex-none ${pulseKey && !nextDisabled ? "guide-pulse" : ""}`}>
        <Button type="submit" disabled={nextDisabled || loading} icon={loading ? <span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/35 border-t-white" /> : undefined} className="w-full touch-manipulation">
          {nextLabel}
        </Button>
      </span>
    </div>
  );
}

/**
 * Parcours guidé (lot 4) : amène un élément à l'écran une fois la mise en
 * page stable (deux images plus tard), en ne bougeant que du strict
 * nécessaire. Jamais vers un endroit périmé : l'élément est relu au moment
 * du défilement, et rien ne se passe s'il a disparu.
 */
export function guideTo(getElement: () => HTMLElement | null | undefined): () => void {
  let second = 0;
  const first = requestAnimationFrame(() => {
    second = requestAnimationFrame(() => getElement()?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  });
  return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
}

// id + tabIndex={-1} : cible du déplacement de focus programmatique à
// chaque changement d'étape (voir l'effet dans PublicBookingFlow), pour que
// les utilisateurs au clavier/lecteur d'écran soient notifiés du nouvel
// écran plutôt que de garder le focus sur un bouton disparu.
//
// Le surtitre (« Étape 1 · Consultation ») n'est plus affiché : la barre de
// progression, juste au-dessus, dit déjà l'étape. Il reste lu par les
// lecteurs d'écran, qui n'ont pas la barre sous les yeux.
// Anneau de focus en `focus-visible` seulement : il apparaissait au
// chargement de la page, sans que personne n'ait rien fait.
export function StepHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description?: string }) {
  return (
    <div className="mb-5">
      <p className="sr-only">{eyebrow}</p>
      <h2 id="booking-step-heading" tabIndex={-1} className="rounded-md text-xl font-semibold leading-tight text-animeo-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-animeo focus-visible:ring-offset-2 sm:text-2xl">{title}</h2>
      {description ? <p className="mt-1 text-sm leading-6 text-animeo-muted">{description}</p> : null}
    </div>
  );
}
