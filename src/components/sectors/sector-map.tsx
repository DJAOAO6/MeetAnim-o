"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { circleBounds, geometryBounds } from "@/lib/geo";
import { pointInPerimeter, type Point, type SectorPerimeter } from "@/lib/interventions";
import type { SectorMapClient } from "@/lib/sectors-shared";
import type { RealMapArea, RealMapPoint, RealMapZoneCircle } from "@/components/tours/real-map";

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
  cabinet: Point | null;
  heightClassName?: string;
  /** Rayon réglable en faisant glisser la poignée du cercle. */
  onRadiusChange?: (radiusKm: number, phase: "drag" | "commit") => void;
  /** Change quand le centre change : la poignée se replace. */
  handleKey?: number;
  frameClassName?: string;
};

/**
 * Carte des secteurs : le périmètre choisi en couleur, les clients dedans
 * en avant, les autres atténués. Le cadrage suit le périmètre choisi.
 */
export function SectorMap({ focus, others = [], clients, cabinet, heightClassName = "h-full min-h-[280px]", onRadiusChange, handleKey = 0, frameClassName }: SectorMapProps) {
  const points = useMemo<RealMapPoint[]>(() => clients.map((client) => {
    const inside = focus ? pointInPerimeter(client, focus) : true;
    return { id: client.id, lat: client.lat, lng: client.lng, label: "", title: client.name, color: inside ? "var(--theme-brand)" : "var(--theme-muted)", dimmed: !inside };
  }), [clients, focus]);

  const areas = useMemo<RealMapArea[]>(() => [
    ...(focus && focus.kind !== "RADIUS" ? [{ id: "focus", geometry: focus.geometry }] : []),
  ], [focus]);

  const zoneCircles = useMemo<RealMapZoneCircle[]>(() => others.flatMap((item) => {
    if (item.perimeter.kind !== "RADIUS") return [];
    return [{ id: item.id, lat: item.perimeter.center.lat, lng: item.perimeter.center.lng, radiusKm: item.perimeter.radiusKm, label: item.name }];
  }), [others]);

  const fitBounds = useMemo(() => {
    if (!focus) return null;
    const bounds = focus.kind === "RADIUS" ? circleBounds(focus.center, focus.radiusKm) : geometryBounds(focus.geometry);
    const token = focus.kind === "RADIUS" ? `${focus.center.lat},${focus.center.lng},${focus.radiusKm}` : `${focus.kind}-${focus.code}`;
    return { ...bounds, token };
  }, [focus]);

  return (
    <RealMap
      points={points}
      heightClassName={heightClassName}
      frameClassName={frameClassName}
      circle={focus?.kind === "RADIUS" ? { lat: focus.center.lat, lng: focus.center.lng, radiusKm: focus.radiusKm } : null}
      circleHandle={Boolean(onRadiusChange) && focus?.kind === "RADIUS"}
      onCircleRadiusChange={onRadiusChange}
      circleHandleResetKey={handleKey}
      areas={areas}
      zoneCircles={zoneCircles}
      fitBounds={fitBounds}
      autoFit={!focus}
      cluster
      practice={cabinet ? { ...cabinet, label: "Cabinet" } : null}
      defaultCenter={cabinet ? [cabinet.lat, cabinet.lng] : null}
      wheelZoom="afterClick"
    />
  );
}
