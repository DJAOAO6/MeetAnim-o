"use client";

import { Check, Plus } from "lucide-react";
import { usePlaceColors } from "@/components/theme/dashboard-theme-provider";
import { Button } from "@/components/ui/button";
import { ORIGINAL_PLACE_COLORS, ORIGINAL_SWATCH, PLACE_KEYS, PLACE_LABELS, PLACE_SWATCHES } from "@/lib/place-colors";

/**
 * Onglet « Couleurs » de l'affichage de l'agenda (maquette validée le
 * 2026-12-21) : une couleur par lieu de rendez-vous, appliquée aussitôt
 * partout et enregistrée pour le compte. « + » ouvre le choix de couleur du
 * navigateur.
 */
export function PlaceColorsPanel() {
  const { placeColors, changePlaceColors } = usePlaceColors();
  const untouched = PLACE_KEYS.every((key) => placeColors[key] === null);

  return (
    <>
      <div className="mt-4 divide-y divide-animeo-border-soft">
        {PLACE_KEYS.map((key) => {
          const chosen = placeColors[key] ?? ORIGINAL_SWATCH[key];
          const custom = !PLACE_SWATCHES.some(({ value }) => value === chosen);
          const choose = (value: string) => changePlaceColors({ ...placeColors, [key]: value === ORIGINAL_SWATCH[key] ? null : value });
          return (
            <div key={key} className="py-3 first:pt-0">
              <p className="flex items-center gap-2 text-sm font-semibold text-animeo-dark">
                <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ backgroundColor: `var(--place-${key})` }} />
                {PLACE_LABELS[key]}
              </p>
              <div role="group" aria-label={`Couleur : ${PLACE_LABELS[key]}`} className="mt-1 flex flex-wrap">
                {PLACE_SWATCHES.map(({ value, name }) => {
                  const active = value === chosen;
                  // La couleur d'origine suit le thème : sa pastille aussi.
                  const paint = value === ORIGINAL_SWATCH[key] ? `var(--place-${key}-original)` : value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-label={name}
                      title={name}
                      aria-pressed={active}
                      onClick={() => choose(value)}
                      className="flex h-11 w-11 items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-animeo-dark"
                    >
                      <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full text-white" style={{ backgroundColor: paint, boxShadow: active ? `0 0 0 2px var(--theme-surface), 0 0 0 4px ${paint}` : undefined }}>
                        {active ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
                      </span>
                    </button>
                  );
                })}
                <label title="Autre couleur" className="relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg focus-within:ring-2 focus-within:ring-animeo-dark">
                  <span
                    aria-hidden="true"
                    className={`flex h-7 w-7 items-center justify-center rounded-full ${custom ? "text-white" : "border border-dashed border-animeo-border-strong text-animeo-muted"}`}
                    style={custom ? { backgroundColor: chosen, boxShadow: `0 0 0 2px var(--theme-surface), 0 0 0 4px ${chosen}` } : undefined}
                  >
                    {custom ? <Check className="h-4 w-4" strokeWidth={3} /> : <Plus className="h-4 w-4" />}
                  </span>
                  <input
                    type="color"
                    value={chosen}
                    aria-label={`Autre couleur : ${PLACE_LABELS[key]}`}
                    onChange={(event) => choose(event.target.value.toLowerCase())}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>
      <Button type="button" variant="secondary" disabled={untouched} onClick={() => changePlaceColors(ORIGINAL_PLACE_COLORS)} className="mt-1 w-full">
        Rétablir les couleurs d’origine
      </Button>
    </>
  );
}
