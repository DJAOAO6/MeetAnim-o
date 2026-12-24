"use client";

import { useId, useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { usePlaceColors, useServiceColors } from "@/components/theme/dashboard-theme-provider";
import { Button } from "@/components/ui/button";
import { SpeciesGlyph } from "@/components/ui/species-avatar";
import type { ServiceSettings } from "@/data/settings";
import { ORIGINAL_PLACE_COLORS, ORIGINAL_SWATCH, PLACE_LABELS, PLACE_SWATCHES, type PlaceKey } from "@/lib/place-colors";

/** Les lieux où le cabinet consulte vraiment : pas de couleur « Au cabinet » pour qui n'y reçoit pas. */
function placesOf(services: ServiceSettings[]): PlaceKey[] {
  const active = services.filter((service) => service.active);
  const cabinet = active.length === 0 || active.some((service) => service.cabinetEnabled);
  const home = active.length === 0 || active.some((service) => service.homeEnabled);
  return [...(cabinet ? ["cabinet" as const] : []), ...(home ? ["home" as const, "sector" as const] : [])];
}

/**
 * Onglet « Couleurs » de l'affichage de l'agenda (maquette validée le
 * 2026-12-21) : une couleur par lieu de rendez-vous, puis, derrière « Voir
 * plus », une couleur par prestation (demande de Loïc, 2026-12-24). Tout
 * s'applique aussitôt et s'enregistre pour le compte.
 */
export function PlaceColorsPanel() {
  const { services } = useAppointments();
  const { placeColors, changePlaceColors } = usePlaceColors();
  const { serviceColors, changeServiceColors } = useServiceColors();
  const chosenServices = Object.keys(serviceColors).length;
  // Des couleurs déjà choisies se voient sans avoir à chercher.
  const [more, setMore] = useState(chosenServices > 0);
  const moreId = useId();
  const places = placesOf(services);
  const active = services.filter((service) => service.active);
  const untouched = places.every((key) => placeColors[key] === null) && chosenServices === 0;

  return (
    <>
      <div className="mt-4 divide-y divide-animeo-border-soft">
        {places.map((key) => (
          <div key={key} className="py-3 first:pt-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-animeo-dark">
              <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ backgroundColor: `var(--place-${key})` }} />
              {PLACE_LABELS[key]}
            </p>
            <Swatches
              label={PLACE_LABELS[key]}
              chosen={placeColors[key] ?? ORIGINAL_SWATCH[key]}
              // La couleur d'origine suit le thème : sa pastille aussi.
              paintOf={(value) => (value === ORIGINAL_SWATCH[key] ? `var(--place-${key}-original)` : value)}
              onChoose={(value) => changePlaceColors({ ...placeColors, [key]: value === ORIGINAL_SWATCH[key] ? null : value })}
            />
          </div>
        ))}
      </div>

      {active.length > 0 ? (
        <div className="border-t border-animeo-border-soft pt-1">
          <button
            type="button"
            aria-expanded={more}
            aria-controls={moreId}
            onClick={() => setMore((current) => !current)}
            className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left text-sm font-semibold text-animeo-dark outline-none focus-visible:ring-2 focus-visible:ring-animeo-dark"
          >
            {more ? "Couleurs par prestation" : "Voir plus : couleurs par prestation"}
            <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 transition ${more ? "rotate-180" : ""}`} />
          </button>
          {more ? (
            <div id={moreId}>
              <p className="pb-1 text-xs text-animeo-muted">Elle remplace la couleur du lieu, que l’icône du rendez-vous montre toujours.</p>
              <ServiceColorsList services={active} colors={serviceColors} onChange={changeServiceColors} />
            </div>
          ) : null}
        </div>
      ) : null}

      <Button type="button" variant="secondary" disabled={untouched} onClick={() => { changePlaceColors(ORIGINAL_PLACE_COLORS); if (chosenServices > 0) changeServiceColors({}); }} className="mt-3 w-full">
        Rétablir les couleurs d’origine
      </Button>
    </>
  );
}

/** Une ligne par prestation ; ses pastilles s'ouvrent dessous, une seule à la fois. */
function ServiceColorsList({ services, colors, onChange }: { services: ServiceSettings[]; colors: Record<string, string>; onChange: (next: Record<string, string>) => void }) {
  const [openId, setOpenId] = useState<string | null>(null);

  function choose(id: string, value: string | null) {
    const next = { ...colors };
    if (value) next[id] = value;
    else delete next[id];
    onChange(next);
  }

  return (
    <ul className="divide-y divide-animeo-border-soft">
      {services.map((service) => {
        const color = colors[service.id];
        const open = openId === service.id;
        return (
          <li key={service.id}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : service.id)}
              className="flex min-h-12 w-full items-center gap-2.5 rounded-lg text-left text-sm text-animeo-dark outline-none focus-visible:ring-2 focus-visible:ring-animeo-dark"
            >
              <SpeciesGlyph species={service.animals[0]} className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{service.name}</span>
              {color
                ? <span aria-label="Couleur choisie" role="img" className="h-5 w-5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                : <span className="shrink-0 text-xs text-animeo-muted">Selon le lieu</span>}
            </button>
            {open ? (
              <div className="pb-2">
                <Swatches label={service.name} chosen={color} onChoose={(value) => choose(service.id, value)} />
                {color ? (
                  <button type="button" onClick={() => choose(service.id, null)} className="min-h-11 rounded-lg px-1 text-sm text-animeo-dark underline decoration-animeo-border-strong underline-offset-4 outline-none hover:decoration-animeo-dark focus-visible:ring-2 focus-visible:ring-animeo-dark">
                    Reprendre la couleur du lieu
                  </button>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Les pastilles proposées ; « + » ouvre le choix de couleur du navigateur. */
function Swatches({ label, chosen, paintOf = (value) => value, onChoose }: { label: string; chosen: string | undefined; paintOf?: (value: string) => string; onChoose: (value: string) => void }) {
  const custom = chosen !== undefined && !PLACE_SWATCHES.some(({ value }) => value === chosen);
  return (
    <div role="group" aria-label={`Couleur : ${label}`} className="mt-1 flex flex-wrap">
      {PLACE_SWATCHES.map(({ value, name }) => {
        const active = value === chosen;
        const paint = paintOf(value);
        return (
          <button
            key={value}
            type="button"
            aria-label={name}
            title={name}
            aria-pressed={active}
            onClick={() => onChoose(value)}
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
          value={chosen ?? PLACE_SWATCHES[0].value}
          aria-label={`Autre couleur : ${label}`}
          onChange={(event) => onChoose(event.target.value.toLowerCase())}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}
