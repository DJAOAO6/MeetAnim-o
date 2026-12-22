"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { circleBounds, geometryBounds } from "@/lib/geo";
import { pointInPerimeter, type Point, type SectorPerimeter } from "@/lib/interventions";
import type { SectorMapClient } from "@/lib/sectors-shared";
import type { MapClientSummary } from "@/data/map-clients";
import { resolveSpeciesColor, speciesArtFor } from "@/data/species";
import { useDashboardTheme } from "@/components/theme/dashboard-theme-provider";
import { MapClientPopup } from "@/components/tours/clients-map";
import type { RealMapArea, RealMapPoint, RealMapZoneArea, RealMapZoneCircle } from "@/components/tours/real-map";

const RealMap = dynamic(() => import("@/components/tours/real-map").then((mod) => mod.RealMap), {
  ssr: false,
  loading: () => <div className="flex h-full min-h-[280px] items-center justify-center rounded-2xl border border-animeo-border bg-animeo-positive-soft text-sm font-bold text-animeo-muted">Chargement de la carte…</div>,
});

type SectorMapProps = {
  /** Périmètre mis en avant (secteur ou intervention choisi). */
  focus: SectorPerimeter | null;
  /** Autres secteurs, en pointillés pour le contexte. */
  others?: { id: string; name: string; perimeter: SectorPerimeter }[];
  clients: SectorMapClient[];
  /** Fiches complètes : la même fenêtre que sur la carte clients. */
  summaries?: MapClientSummary[];
  cabinet: Point | null;
  heightClassName?: string;
  /** Rayon réglable en faisant glisser la poignée du cercle. */
  onRadiusChange?: (radiusKm: number, phase: "drag" | "commit") => void;
  /** Change quand le centre change : la poignée se replace. */
  handleKey?: number;
  frameClassName?: string;
  /** Commandes posées sur la carte (recentrer, plein écran). */
  controls?: ReactNode;
  /** Bas à gauche : la légende. */
  bottomOverlay?: ReactNode;
  /** Change à chaque « Recentrer » : la carte se recadre sur le périmètre. */
  recenterKey?: number;
};

/**
 * Carte des secteurs : le périmètre choisi en couleur, les clients dedans
 * en avant, les autres atténués. Le cadrage suit le périmètre choisi.
 */
export function SectorMap({ focus, others = [], clients, summaries = [], cabinet, heightClassName = "h-full min-h-[280px]", onRadiusChange, handleKey = 0, frameClassName, controls, bottomOverlay, recenterKey = 0 }: SectorMapProps) {
  // Client choisi sur la carte : son nom, son lieu, et sa fiche.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ? clients.find((client) => client.id === selectedId) ?? null : null;
  const { theme } = useDashboardTheme();
  const summary = selected ? summaries.find((item) => item.id === selected.clientId) ?? null : null;
  const summaryLocation = summary && selected ? summary.locations.find((location) => location.key === selected.id) ?? null : null;

  useEffect(() => {
    if (!selectedId) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setSelectedId(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selectedId]);

  const points = useMemo<RealMapPoint[]>(() => clients.map((client) => {
    const inside = focus ? pointInPerimeter(client, focus) : true;
    // Même marqueur que la carte clients : silhouette et couleur de l'espèce.
    const art = client.species ? speciesArtFor(client.species) : null;
    return {
      id: client.id, lat: client.lat, lng: client.lng,
      label: art ? "" : initialsOf(client.name),
      glyph: art?.src,
      title: `${client.name}${client.detail ? ` · ${client.detail}` : ""}${inside ? "" : " · hors du périmètre"}`,
      color: client.species ? resolveSpeciesColor(theme.speciesColors, client.species) : "var(--theme-brand)",
      dimmed: !inside,
    };
  }), [clients, focus, theme.speciesColors]);

  const areas = useMemo<RealMapArea[]>(() => [
    ...(focus && focus.kind !== "RADIUS" ? [{ id: "focus", geometry: focus.geometry }] : []),
  ], [focus]);

  const zoneCircles = useMemo<RealMapZoneCircle[]>(() => others.flatMap((item) => {
    if (item.perimeter.kind !== "RADIUS") return [];
    return [{ id: item.id, lat: item.perimeter.center.lat, lng: item.perimeter.center.lng, radiusKm: item.perimeter.radiusKm, label: item.name }];
  }), [others]);

  const zoneAreas = useMemo<RealMapZoneArea[]>(() => others.flatMap((item) => (
    item.perimeter.kind === "RADIUS" ? [] : [{ id: item.id, geometry: item.perimeter.geometry, label: item.name }]
  )), [others]);

  const fitBounds = useMemo(() => {
    // Rien de choisi : tous les secteurs à l'écran. Un client lointain ne
    // doit pas les repousser hors de la carte.
    if (!focus) {
      if (others.length === 0) return null;
      const all = others.map((item) => boundsOf(item.perimeter));
      return {
        south: Math.min(...all.map((item) => item.south)), west: Math.min(...all.map((item) => item.west)),
        north: Math.max(...all.map((item) => item.north)), east: Math.max(...all.map((item) => item.east)),
        token: `tous-${others.map((item) => `${item.id}:${JSON.stringify(boundsOf(item.perimeter))}`).join("|")}`,
      };
    }
    const bounds = boundsOf(focus);
    const token = focus.kind === "RADIUS" ? `${focus.center.lat},${focus.center.lng},${focus.radiusKm}` : `${focus.kind}-${focus.code}`;
    return { ...bounds, token: `${token}#${recenterKey}` };
  }, [focus, others, recenterKey]);

  return (
    <div className="relative h-full">
    <RealMap
      points={points}
      selectedId={selected?.id}
      onSelect={(id) => setSelectedId((current) => (current === id ? null : id))}
      onBackgroundClick={() => setSelectedId(null)}
      controls={controls}
      bottomOverlay={bottomOverlay}
      heightClassName={heightClassName}
      frameClassName={frameClassName}
      circle={focus?.kind === "RADIUS" ? { lat: focus.center.lat, lng: focus.center.lng, radiusKm: focus.radiusKm } : null}
      circleHandle={Boolean(onRadiusChange) && focus?.kind === "RADIUS"}
      onCircleRadiusChange={onRadiusChange}
      circleHandleResetKey={handleKey}
      areas={areas}
      zoneCircles={zoneCircles}
      zoneAreas={zoneAreas}
      fitBounds={fitBounds}
      autoFit={!focus && others.length === 0}
      cluster
      practice={cabinet ? { ...cabinet, label: "Cabinet" } : null}
      defaultCenter={cabinet ? [cabinet.lat, cabinet.lng] : null}
      wheelZoom="afterClick"
    />
    {selected && summary ? (
      <div className="anim-pop absolute left-3 right-3 top-3 z-[600] max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl sm:left-16 sm:right-auto sm:w-80" role="dialog" aria-label={`Client : ${selected.name}`}>
        <MapClientPopup client={summary} location={summaryLocation} onClose={() => setSelectedId(null)} practice={cabinet ? { ...cabinet, from: "du cabinet" } : null} />
      </div>
    ) : selected ? (
      <div className="anim-pop absolute left-3 right-3 top-3 z-[600] rounded-xl border border-animeo-border bg-animeo-surface p-3 shadow-lg sm:left-16 sm:right-auto sm:w-72" role="dialog" aria-label={`Client : ${selected.name}`}>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-animeo-dark">{selected.name}</p>
            {selected.detail ? <p className="truncate text-xs text-animeo-muted">{selected.detail}</p> : null}
          </div>
          <button type="button" onClick={() => setSelectedId(null)} aria-label="Fermer" className="-m-1 flex h-9 w-9 handheld:h-11 handheld:w-11 shrink-0 items-center justify-center rounded-lg text-animeo-muted hover:bg-animeo-surface-alt hover:text-animeo-dark">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <Link href={`/dashboard/clients/${selected.clientId}`} className="mt-2 inline-flex min-h-10 handheld:min-h-11 items-center text-sm font-semibold text-animeo underline-offset-2 hover:underline">Ouvrir la fiche</Link>
      </div>
    ) : null}
    </div>
  );
}

function boundsOf(perimeter: SectorPerimeter) {
  return perimeter.kind === "RADIUS" ? circleBounds(perimeter.center, perimeter.radiusKm) : geometryBounds(perimeter.geometry);
}

function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}
