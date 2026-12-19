import "server-only";
import { z } from "zod";
import { geometryBounds, simplifyGeometry, type GeoBounds, type TerritoryGeometry } from "@/lib/geo";

/**
 * Contour d'un territoire : commune, département ou région, allégé et mis
 * en cache. Servi à la carte (/api/territory) et recopié dans un secteur
 * d'intervention à son enregistrement : le contour d'un secteur vient
 * toujours d'ici, jamais du navigateur.
 *
 * Sources officielles, sans clé :
 *  - commune : geo.api.gouv.fr (contour fourni directement, léger) ;
 *  - département et région : Géoplateforme IGN, Admin Express. Réponse lente
 *    et variable (1 à 30 s) : d'où le cache, les contours ne changeant
 *    qu'une fois par an.
 */

export const TERRITORY_TYPES = ["commune", "departement", "region"] as const;
export type TerritoryType = (typeof TERRITORY_TYPES)[number];

// Tolérance de simplification, en degrés : ~20 m pour une commune, ~150 m
// pour un département, ~300 m pour une région.
const TOLERANCE: Record<TerritoryType, number> = { commune: 0.0002, departement: 0.0015, region: 0.003 };
const IGN_WFS = "https://data.geopf.fr/wfs/ows";
const IGN_LAYERS: Record<Exclude<TerritoryType, "commune">, string[]> = {
  // Petite échelle d'abord pour une région (≈ 50 ko), échelle normale en repli.
  region: ["ADMINEXPRESS-COG-CARTO-PE.LATEST:region", "ADMINEXPRESS-COG-CARTO.LATEST:region"],
  departement: ["ADMINEXPRESS-COG-CARTO.LATEST:departement", "ADMINEXPRESS-COG-CARTO-PE.LATEST:departement"],
};
const TIMEOUT_MS = 25_000;

export type Territory = { geometry: TerritoryGeometry; bounds: GeoBounds };
// Cache du processus : un contour déjà servi ne repart jamais chez l'IGN.
const cache = new Map<string, Territory>();

const geometrySchema = z.union([
  z.object({ type: z.literal("Polygon"), coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))) }),
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(z.array(z.tuple([z.number(), z.number()])))) }),
]);

async function fetchGeometry(url: string): Promise<TerritoryGeometry | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return null;
    const body = (await response.json()) as { geometry?: unknown; features?: Array<{ geometry?: unknown }> };
    const parsed = geometrySchema.safeParse(body.features?.[0]?.geometry ?? body.geometry);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function fetchTerritory(type: TerritoryType, code: string): Promise<Territory | null> {
  let geometry: TerritoryGeometry | null = null;
  if (type === "commune") {
    geometry = await fetchGeometry(`https://geo.api.gouv.fr/communes/${code}?format=geojson&geometry=contour`);
  } else {
    for (const layer of IGN_LAYERS[type]) {
      const url = new URL(IGN_WFS);
      url.searchParams.set("service", "WFS");
      url.searchParams.set("version", "2.0.0");
      url.searchParams.set("request", "GetFeature");
      url.searchParams.set("typeNames", layer);
      url.searchParams.set("outputFormat", "application/json");
      url.searchParams.set("CQL_FILTER", `code_insee='${code}'`);
      geometry = await fetchGeometry(url.toString());
      if (geometry) break;
    }
  }
  if (!geometry) return null;
  const simplified = simplifyGeometry(geometry, TOLERANCE[type]);
  return { geometry: simplified, bounds: geometryBounds(simplified) };
}


/** Contour d'un territoire, depuis le cache ou la source officielle ; null si elle ne répond pas. */
export async function loadTerritory(type: TerritoryType, code: string): Promise<Territory | null> {
  if (!/^[0-9AB]{2,5}$/.test(code)) return null;
  const key = `${type}:${code}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const territory = await fetchTerritory(type, code);
  if (territory) cache.set(key, territory);
  return territory;
}
