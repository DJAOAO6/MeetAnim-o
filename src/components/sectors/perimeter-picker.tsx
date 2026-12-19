"use client";

import { useEffect, useId, useState, type Dispatch, type SetStateAction } from "react";
import { UnifiedSearch, type UnifiedSearchSelection } from "@/components/search/unified-search";
import { geometryBounds, type TerritoryGeometry } from "@/lib/geo";
import { SECTOR_RADIUS_MAX_KM, SECTOR_RADIUS_MIN_KM, type Point, type SectorPerimeter } from "@/lib/interventions";
import type { SectorInput } from "@/lib/sectors-actions";

export type PlaceKind = "commune" | "departement" | "region" | "address";

export type PerimeterDraft = {
  place: { label: string; context: string; type: PlaceKind; code: string | null; center: Point | null } | null;
  /** « Rayon » ou « Limites ». */
  shape: "radius" | "limits";
  radiusKm: number;
  geometry: TerritoryGeometry | null;
  geometryState: "idle" | "loading" | "ready" | "unavailable";
};

export const EMPTY_DRAFT: PerimeterDraft = { place: null, shape: "radius", radiusKm: 15, geometry: null, geometryState: "idle" };

const LIMIT_KIND: Record<Exclude<PlaceKind, "address">, Exclude<SectorPerimeter["kind"], "RADIUS">> = { commune: "COMMUNE", departement: "DEPARTEMENT", region: "REGION" };

/** Territoire dont on peut prendre les limites : la commune d'une adresse, ou le lieu lui-même. */
function limitsOf(place: PerimeterDraft["place"]): { type: Exclude<PlaceKind, "address">; code: string } | null {
  if (!place?.code) return null;
  return { type: place.type === "address" ? "commune" : place.type, code: place.code };
}

function geometryCenter(geometry: TerritoryGeometry): Point {
  const { south, west, north, east } = geometryBounds(geometry);
  return { lat: (south + north) / 2, lng: (west + east) / 2 };
}

/** Le périmètre que décrit le formulaire, pour la carte d'aperçu ; null tant qu'il est incomplet. */
export function draftPerimeter(draft: PerimeterDraft): SectorPerimeter | null {
  const place = draft.place;
  if (!place) return null;
  if (draft.shape === "limits") {
    const limits = limitsOf(place);
    if (!limits || !draft.geometry) return null;
    return { kind: LIMIT_KIND[limits.type], label: place.label, code: limits.code, center: place.center ?? geometryCenter(draft.geometry), geometry: draft.geometry };
  }
  const center = place.center ?? (draft.geometry ? geometryCenter(draft.geometry) : null);
  if (!center) return null;
  return { kind: "RADIUS", label: place.label, center, radiusKm: draft.radiusKm };
}

/** Ce qu'on envoie au serveur : il recharge lui-même le contour officiel. */
export function draftToSectorInput(draft: PerimeterDraft, name: string): SectorInput | null {
  const perimeter = draftPerimeter(draft);
  if (!perimeter || !draft.place) return null;
  return {
    name: name.trim() || draft.place.label,
    kind: perimeter.kind,
    label: draft.place.label,
    center: perimeter.center,
    radiusKm: perimeter.kind === "RADIUS" ? perimeter.radiusKm : null,
    code: perimeter.kind === "RADIUS" ? null : perimeter.code,
  };
}

/** Brouillon depuis un secteur enregistré (modification). */
export function draftFromPerimeter(perimeter: SectorPerimeter): PerimeterDraft {
  if (perimeter.kind === "RADIUS") {
    return { place: { label: perimeter.label, context: "", type: "address", code: null, center: perimeter.center }, shape: "radius", radiusKm: perimeter.radiusKm, geometry: null, geometryState: "idle" };
  }
  const type = perimeter.kind === "COMMUNE" ? "commune" : perimeter.kind === "DEPARTEMENT" ? "departement" : "region";
  return { place: { label: perimeter.label, context: "", type, code: perimeter.code, center: perimeter.center }, shape: "limits", radiusKm: 15, geometry: perimeter.geometry, geometryState: "ready" };
}

const limitsLabel: Record<Exclude<PlaceKind, "address">, string> = { commune: "Limites de la commune", departement: "Limites du département", region: "Limites de la région" };

const inputClassName = "h-11 w-full rounded-md border border-animeo-border-strong bg-animeo-surface px-3.5 text-sm text-animeo-dark outline-none transition focus:border-animeo";

export function PerimeterPicker({ draft, onChange }: { draft: PerimeterDraft; onChange: Dispatch<SetStateAction<PerimeterDraft>> }) {
  const radiusId = useId();
  const limits = limitsOf(draft.place);
  const [searchKey, setSearchKey] = useState(0);

  // Le contour officiel, pour l'aperçu, quand on choisit les limites (ou un
  // lieu sans centre : département, région).
  const wantsGeometry = Boolean(limits) && (draft.shape === "limits" || !draft.place?.center);
  const geometryKey = wantsGeometry && limits ? `${limits.type}:${limits.code}` : null;
  useEffect(() => {
    if (!geometryKey || draft.geometryState === "ready") return;
    const [type, code] = geometryKey.split(":");
    const controller = new AbortController();
    onChange((current) => ({ ...current, geometryState: "loading" }));
    const stillWanted = (current: PerimeterDraft) => { const now = limitsOf(current.place); return now != null && `${now.type}:${now.code}` === geometryKey; };
    fetch(`/api/territory?type=${type}&code=${encodeURIComponent(code)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("unavailable");
        const body = (await response.json()) as { geometry: TerritoryGeometry };
        onChange((current) => (stillWanted(current) ? { ...current, geometry: body.geometry, geometryState: "ready" } : current));
      })
      .catch((error: unknown) => {
        if ((error as { name?: string }).name === "AbortError") return;
        onChange((current) => (stillWanted(current) ? { ...current, geometry: null, geometryState: "unavailable" } : current));
      });
    return () => controller.abort();
    // Une seule requête par territoire choisi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometryKey]);

  function select(selection: UnifiedSearchSelection) {
    if (selection.kind === "place") {
      const place = selection.place;
      const code = place.id.replace(/^(commune|departement|region)-/, "");
      const hasCenter = place.lat != null && place.lng != null;
      onChange({
        ...draft,
        place: { label: place.label, context: place.context, type: place.type, code, center: hasCenter ? { lat: place.lat as number, lng: place.lng as number } : null },
        // Un département ou une région se prennent par leurs limites.
        shape: place.type === "commune" ? draft.shape : "limits",
        geometry: null,
        geometryState: "idle",
      });
    } else if (selection.kind === "address") {
      const address = selection.address;
      onChange({
        ...draft,
        place: { label: address.label, context: `${address.postcode} · ${address.city}`, type: "address", code: address.citycode ?? null, center: { lat: address.latitude, lng: address.longitude } },
        shape: "radius",
        geometry: null,
        geometryState: "idle",
      });
    }
  }

  function setRadius(value: number) {
    if (!Number.isFinite(value)) return;
    onChange({ ...draft, radiusKm: Math.min(SECTOR_RADIUS_MAX_KM, Math.max(SECTOR_RADIUS_MIN_KM, Math.round(value))) });
  }

  return (
    <div className="space-y-4">
      <div>
        <span className="mb-2 block text-sm font-bold text-animeo-dark">Lieu</span>
        <UnifiedSearch
          key={searchKey}
          sources={["place", "address"]}
          placeholder="Adresse, commune, code postal, département ou région"
          defaultValue={draft.place?.label ?? ""}
          onSelect={select}
          onSubmitFreeText={() => setSearchKey((key) => key + 1)}
        />
        {draft.place?.context ? <p className="mt-1.5 text-sm text-animeo-muted">{draft.place.label} · {draft.place.context}</p> : null}
      </div>

      {draft.place ? (
        <fieldset>
          <legend className="sr-only">Forme du secteur</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <ShapeOption
              checked={draft.shape === "radius"}
              disabled={!draft.place.center && draft.geometryState !== "ready"}
              label="Rayon autour du lieu"
              onSelect={() => onChange({ ...draft, shape: "radius" })}
            />
            <ShapeOption
              checked={draft.shape === "limits"}
              disabled={!limits}
              label={limits ? limitsLabel[limits.type] : "Limites de la commune"}
              onSelect={() => onChange({ ...draft, shape: "limits", geometryState: draft.geometry ? "ready" : "idle" })}
            />
          </div>
        </fieldset>
      ) : null}

      {draft.place && draft.shape === "radius" ? (
        <div>
          <label htmlFor={radiusId} className="mb-2 block text-sm font-bold text-animeo-dark">Rayon</label>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={SECTOR_RADIUS_MIN_KM}
              max={SECTOR_RADIUS_MAX_KM}
              value={draft.radiusKm}
              onChange={(event) => setRadius(Number(event.target.value))}
              aria-label="Rayon en kilomètres"
              className="h-2 flex-1 accent-animeo"
            />
            <div className="flex items-center gap-1.5">
              <input
                id={radiusId}
                type="number"
                inputMode="numeric"
                min={SECTOR_RADIUS_MIN_KM}
                max={SECTOR_RADIUS_MAX_KM}
                value={draft.radiusKm}
                onChange={(event) => setRadius(Number(event.target.value))}
                className={`${inputClassName} w-20 text-right tabular-nums`}
              />
              <span className="text-sm text-animeo-muted">km</span>
            </div>
          </div>
          <p className="mt-1.5 text-sm text-animeo-muted">Distance à vol d’oiseau. Vous pouvez aussi faire glisser la poignée du cercle sur la carte.</p>
        </div>
      ) : null}

      {draft.place && draft.shape === "limits" && draft.geometryState === "loading" ? (
        <p className="text-sm text-animeo-muted" role="status">Chargement du contour officiel…</p>
      ) : null}
      {draft.place && draft.shape === "limits" && draft.geometryState === "unavailable" ? (
        <div className="rounded-lg border border-animeo-warning-border bg-animeo-warning-soft px-3.5 py-3 text-sm text-animeo-dark" role="alert">
          <p>Le contour officiel est indisponible pour le moment.</p>
          {draft.place.center ? (
            <button type="button" className="mt-1.5 font-semibold text-animeo underline underline-offset-2" onClick={() => onChange({ ...draft, shape: "radius" })}>
              Utiliser un rayon à la place
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ShapeOption({ checked, disabled, label, onSelect }: { checked: boolean; disabled: boolean; label: string; onSelect: () => void }) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm font-medium transition has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 ${checked ? "border-animeo bg-animeo-soft text-animeo-dark" : "border-animeo-border bg-animeo-surface text-animeo-muted hover:text-animeo-dark"}`}>
      <input type="radio" checked={checked} disabled={disabled} onChange={onSelect} className="accent-animeo" />
      {label}
    </label>
  );
}
