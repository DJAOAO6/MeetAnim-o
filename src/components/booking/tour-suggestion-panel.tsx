"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Check, ChevronDown, Loader2, MapPin, PawPrint } from "lucide-react";
import { getSuggestedToursForAddressAction, type TourSuggestion } from "@/lib/tour-suggestions";
import { Button } from "@/components/ui/button";

/** Un seul passage détaillé d'emblée ; les autres derrière un lien (§8). */
const VISIBLE_TOURS = 1;
/** Le temps de laisser finir une saisie d'adresse avant d'interroger le serveur (§17). */
const LOOKUP_DEBOUNCE_MS = 400;

type Chosen = { tourId: string; dateId: string; time: string } | null;

/**
 * Passages de tournée proposés pour l'adresse saisie.
 *
 * L'idée à faire passer tient en une phrase, et elle est écrite telle quelle
 * dans l'encart : *le professionnel sera déjà près de chez vous ce jour-là*.
 * Le visiteur n'a pas à comprendre ce qu'est une tournée, une zone ou une
 * occurrence — seulement qu'un créneau est plus simple à organiser qu'un
 * autre.
 *
 * Rien n'est imposé : la suggestion s'ignore, et le créneau déjà choisi reste
 * valable. C'est une recommandation, pas une condition.
 */
export function TourSuggestionPanel({ slug, professionalFirstName, zoneId, point = null, durationMinutes, dateId, time, onPick, onDismiss, onCountChange }: {
  /** Lien public du cabinet, qui désigne les tournées concernées. */
  slug: string;
  /** « Pauline sera déjà dans votre secteur » plutôt que « Le professionnel ». */
  professionalFirstName: string;
  /** Zone déduite de l'adresse ; null tant qu'aucune zone ne correspond. */
  zoneId: string | null;
  /** Position de l'adresse choisie : les interventions de secteur qui la couvrent. */
  point?: { lat: number; lng: number } | null;
  durationMinutes: number;
  /** Créneau actuellement retenu, pour marquer celui qui vient d'une tournée. */
  dateId: string | null;
  time: string | null;
  onPick: (choice: { tourName: string; dateId: string; dateLabel: string; time: string }) => void;
  onDismiss: () => void;
  /** Nombre de passages proposés : l'étape masque son bandeau de secteur quand il y en a. */
  onCountChange: (count: number) => void;
}) {
  const [suggestions, setSuggestions] = useState<TourSuggestion[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  // Créneau pris dans la liste : elle reste affichée, le choix coché.
  const [pickedHere, setPickedHere] = useState(false);
  // Le créneau d'origine, retiré de la liste parce qu'il tombait déjà dans
  // un passage : il reste retiré après un choix dans la liste.
  const [excludedSlot, setExcludedSlot] = useState<{ dateId: string; time: string } | null>(null);

  // Nouvelle adresse : la recherche repart, et les propositions précédentes
  // — qui décrivaient un autre secteur — disparaissent aussitôt (§10).
  const lat = point?.lat;
  const lng = point?.lng;
  const lookupKey = zoneId || lat !== undefined ? `${zoneId ?? ""}|${lat ?? ""},${lng ?? ""}` : null;
  const [lookedUpZone, setLookedUpZone] = useState<string | null>(lookupKey);
  if (lookedUpZone !== lookupKey) {
    setLookedUpZone(lookupKey);
    setSuggestions(null);
    onCountChange(0);
    setExpanded(false);
    setDismissed(false);
  }

  useEffect(() => {
    if (!zoneId && lat === undefined) return;

    let cancelled = false;
    const timeout = setTimeout(() => {
      getSuggestedToursForAddressAction(slug, { zoneId, durationMinutes, point: lat !== undefined && lng !== undefined ? { lat, lng } : null })
        .then((result) => { if (!cancelled) { setSuggestions(result); onCountChange(result.length); } })
        // Une panne réseau ne doit jamais gêner la réservation : la suggestion
        // est un bonus, son absence se traduit par un silence (§12).
        .catch(() => { if (!cancelled) { setSuggestions([]); onCountChange(0); } });
    }, LOOKUP_DEBOUNCE_MS);

    return () => { cancelled = true; clearTimeout(timeout); };
  }, [slug, zoneId, lat, lng, durationMinutes, onCountChange]);

  if (!lookupKey || dismissed) return null;

  // « En cours » se déduit de l'état plutôt que de se stocker : une zone
  // connue dont on n'a pas encore la réponse, c'est une recherche en cours.
  if (suggestions === null) {
    return (
      <p className="mt-4 flex items-center gap-2 rounded-lg border border-animeo-border bg-animeo-bg px-4 py-3 text-sm font-bold text-animeo-muted">
        <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
        Recherche des passages prévus dans votre secteur…
      </p>
    );
  }

  // Aucun passage : rien ne s'affiche, et le parcours continue comme avant.
  if (!suggestions || suggestions.length === 0) return null;

  // Le créneau choisi tombe déjà pendant un passage : on le dit, et on ne le
  // recommande pas une seconde fois (audit du 2026-12-07, A8). Choisi dans
  // cette liste, il y reste, coché.
  const matching = !pickedHere && dateId && time ? suggestions.find((suggestion) => suggestion.dates.some((date) => date.dateId === dateId && date.slots.includes(time))) : undefined;
  const exclude = matching && dateId && time ? { dateId, time } : pickedHere ? excludedSlot : null;
  const offered = exclude
    ? suggestions
      .map((suggestion) => ({ ...suggestion, dates: suggestion.dates.map((date) => ({ ...date, slots: date.dateId === exclude.dateId ? date.slots.filter((slot) => slot !== exclude.time) : date.slots })).filter((date) => date.slots.length > 0) }))
      .filter((suggestion) => suggestion.dates.length > 0)
    : suggestions;
  const matchingNote = matching ? (
    <p role="status" className="mt-4 flex items-start gap-2 rounded-lg border border-animeo-positive/35 bg-animeo-positive-soft/60 px-4 py-3 text-sm leading-6 text-animeo-dark">
      <Check aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-animeo-positive" />
      <span>Votre créneau tombe déjà pendant un passage de {professionalFirstName} dans votre secteur ({matching.tourName}).</span>
    </p>
  ) : null;
  if (offered.length === 0) return matchingNote;

  const shown = expanded ? offered : offered.slice(0, VISIBLE_TOURS);
  const hidden = offered.length - shown.length;
  const chosen: Chosen = dateId && time ? { tourId: "", dateId, time } : null;

  return (
    <>
    {matchingNote}
    <section
      aria-labelledby="tour-suggestion-title"
      // Teinte d'accent distincte du formulaire : on doit voir d'un coup d'œil
      // que c'est une recommandation, pas un champ à remplir.
      className="mt-4 min-w-0 rounded-lg border border-animeo-positive/35 bg-animeo-positive-soft/60 p-3 sm:p-5"
    >
      <h3 id="tour-suggestion-title" className="flex items-center gap-2 text-base font-semibold text-animeo-dark">
        <PawPrint aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-positive" />
        Un passage est prévu près de chez vous
      </h3>
      <p className="mt-1 text-sm leading-6 text-animeo-dark/80">
        {professionalFirstName} sera déjà dans votre secteur ces jours-là : ces créneaux sont plus simples à organiser.
        Vous restez libre de garder le vôtre.
      </p>

      <div className="mt-4 grid gap-2">
        {shown.map((suggestion) => (
          <article key={suggestion.tourId} className="min-w-0 rounded-md border border-animeo-border bg-white p-3">
            <header className="flex items-start gap-2.5">
              <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-animeo-positive" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-animeo-dark">{suggestion.tourName}</p>
                {suggestion.areaLabel ? <p className="truncate text-xs text-animeo-muted">Secteur : {suggestion.areaLabel}</p> : null}
              </div>
            </header>

            {suggestion.dates.map((date) => (
              <div key={date.dateId} className="mt-3">
                <p className="flex items-center gap-2 text-xs font-semibold text-animeo-dark">
                  <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-animeo-muted" />
                  <span className="capitalize">{date.label}</span>
                </p>
                <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={`Créneaux du ${date.label}`}>
                  {date.slots.map((slot) => {
                    const selected = chosen?.dateId === date.dateId && chosen.time === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => { if (!pickedHere) setExcludedSlot(exclude); setPickedHere(true); onPick({ tourName: suggestion.tourName, dateId: date.dateId, dateLabel: date.label, time: slot }); }}
                        className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3.5 text-sm font-semibold tabular-nums transition ${
                          selected
                            ? "border-animeo-positive bg-animeo-positive text-white"
                            : "border-animeo-border bg-white text-animeo-dark hover:border-animeo-positive"
                        }`}
                      >
                        {/* L'état retenu ne tient pas qu'à la couleur : une coche le dit aussi. */}
                        {selected ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : null}
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </article>
        ))}
      </div>

      {hidden > 0 ? (
        <Button type="button" variant="secondary" onClick={() => setExpanded(true)} icon={<ChevronDown aria-hidden="true" className="h-4 w-4" />} className="mt-3">
          Autres passages ({hidden})
        </Button>
      ) : null}

      <Button type="button" variant="secondary" onClick={() => { setDismissed(true); onCountChange(0); onDismiss(); }} className="mt-3 w-full whitespace-normal sm:w-auto">
        Garder mon créneau
      </Button>
    </section>
    </>
  );
}
