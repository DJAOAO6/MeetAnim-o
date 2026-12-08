import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/dal";
import { getBusinessProfile } from "@/lib/business-profile-actions";
import { reverseGeocode } from "@/lib/maps/geocoding-provider";

/**
 * Météo du jour pour la barre du haut (refonte de l'accueil, 2026-12-08).
 *
 * Source : Open-Meteo, sans clé (accepté par Loïc le 2026-12-08). Ce qui
 * part chez eux : une position arrondie au centième de degré (~1 km), rien
 * d'autre — ni nom, ni client, ni identifiant de l'espace.
 *
 * La position : celle du navigateur si elle est fournie (seulement quand
 * l'autorisation est déjà donnée, voir WeatherNow), sinon le cabinet, puis le
 * point de départ des tournées, puis la commune du secteur d'intervention.
 *
 * Réservée aux comptes connectés : ce n'est pas un relais public. Réponse
 * gardée 30 minutes par position : la barre est affichée sur chaque page.
 */

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});

const forecastSchema = z.object({
  current: z.object({
    temperature_2m: z.number(),
    weather_code: z.number(),
    is_day: z.number().optional(),
  }),
});

export type WeatherNowData = { temperature: number; code: number; isDay: boolean; city: string | null };

const TTL_MS = 30 * 60 * 1000;
const TIMEOUT_MS = 6_000;
const cache = new Map<string, { at: number; data: WeatherNowData }>();
const cityCache = new Map<string, string | null>();

const round = (value: number) => Math.round(value * 100) / 100;

async function cityAt(latitude: number, longitude: number): Promise<string | null> {
  const key = `${latitude},${longitude}`;
  if (cityCache.has(key)) return cityCache.get(key) ?? null;
  const place = await reverseGeocode(latitude, longitude);
  const city = place?.city || null;
  cityCache.set(key, city);
  return city;
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) return NextResponse.json({ error: "Non connecté" }, { status: 401 });

  let latitude: number | null = null;
  let longitude: number | null = null;
  let city: string | null = null;

  const parsed = querySchema.safeParse({ lat: request.nextUrl.searchParams.get("lat"), lon: request.nextUrl.searchParams.get("lon") });
  if (parsed.success) {
    latitude = round(parsed.data.lat);
    longitude = round(parsed.data.lon);
  } else {
    const profile = await getBusinessProfile();
    const candidates: Array<[number | null, number | null, string | null]> = [
      [profile.latitude, profile.longitude, profile.city || null],
      [profile.departureLatitude, profile.departureLongitude, null],
      [profile.serviceAreaLatitude, profile.serviceAreaLongitude, profile.serviceAreaLabel],
    ];
    const found = candidates.find(([lat, lon]) => lat !== null && lon !== null);
    if (!found) return NextResponse.json({ unavailable: true }, { status: 200 });
    latitude = round(found[0]!);
    longitude = round(found[1]!);
    city = found[2];
  }

  const key = `${latitude},${longitude}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < TTL_MS) return NextResponse.json(cached.data);

  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", String(latitude));
    url.searchParams.set("longitude", String(longitude));
    url.searchParams.set("current", "temperature_2m,weather_code,is_day");
    url.searchParams.set("timezone", "Europe/Paris");
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!response.ok) return NextResponse.json({ unavailable: true });
    const body = forecastSchema.safeParse(await response.json());
    if (!body.success) return NextResponse.json({ unavailable: true });

    const data: WeatherNowData = {
      temperature: Math.round(body.data.current.temperature_2m),
      code: body.data.current.weather_code,
      isDay: body.data.current.is_day !== 0,
      city: city ?? await cityAt(latitude, longitude),
    };
    cache.set(key, { at: Date.now(), data });
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ unavailable: true });
  }
}
