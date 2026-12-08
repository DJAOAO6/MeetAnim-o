"use client";

import { useEffect, useState } from "react";
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, Moon, Sun, type LucideIcon } from "lucide-react";
import type { WeatherNowData } from "@/app/api/meteo/route";

/** Codes météo de l'OMM (WMO), tels que les donne Open-Meteo. */
function describe(code: number, isDay: boolean): { label: string; Icon: LucideIcon } {
  if (code === 0) return { label: "Ciel dégagé", Icon: isDay ? Sun : Moon };
  if (code <= 2) return { label: "Peu nuageux", Icon: isDay ? CloudSun : CloudMoon };
  if (code === 3) return { label: "Couvert", Icon: Cloud };
  if (code === 45 || code === 48) return { label: "Brouillard", Icon: CloudFog };
  if (code >= 51 && code <= 57) return { label: "Bruine", Icon: CloudDrizzle };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: "Pluie", Icon: CloudRain };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "Neige", Icon: CloudSnow };
  if (code >= 95) return { label: "Orage", Icon: CloudLightning };
  return { label: "Météo", Icon: Cloud };
}

/**
 * Position du navigateur, seulement si l'autorisation est déjà accordée :
 * aucune demande d'autorisation ne s'affiche au chargement d'une page (même
 * règle que la carte, voir useGeolocation). Sinon, le serveur prend le cabinet.
 */
async function grantedPosition(): Promise<{ lat: number; lon: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation || !navigator.permissions) return null;
  try {
    const status = await navigator.permissions.query({ name: "geolocation" });
    if (status.state !== "granted") return null;
    return await new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (result) => resolve({ lat: result.coords.latitude, lon: result.coords.longitude }),
        () => resolve(null),
        { maximumAge: 15 * 60 * 1000, timeout: 5000 },
      );
    });
  } catch {
    return null;
  }
}

/**
 * La météo du jour dans la barre du haut : icône, température, ville.
 * Indisponible (pas de position, service muet) : rien ne s'affiche — pas
 * d'erreur pour un renseignement d'agrément.
 */
export function WeatherNow() {
  const [weather, setWeather] = useState<WeatherNowData | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const position = await grantedPosition();
      const query = position ? `?lat=${position.lat.toFixed(2)}&lon=${position.lon.toFixed(2)}` : "";
      try {
        const response = await fetch(`/api/meteo${query}`);
        if (!response.ok) return;
        const body = await response.json() as WeatherNowData | { unavailable: true };
        if (!cancelled && "temperature" in body) setWeather(body);
      } catch {
        // Hors ligne ou service muet : la barre s'en passe.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (!weather) return null;
  const { label, Icon } = describe(weather.code, weather.isDay);

  return (
    <p data-testid="weather-now" className="hidden shrink-0 items-center gap-1.5 text-sm text-animeo-text lg:flex" title={`${label}${weather.city ? ` à ${weather.city}` : ""}`}>
      <Icon aria-hidden="true" className="h-[18px] w-[18px] text-animeo-accent" />
      <span className="sr-only">{label}, </span>
      <span className="font-semibold tabular-nums text-animeo-dark">{weather.temperature}°</span>
      {weather.city ? <span className="hidden max-w-32 truncate xl:inline">{weather.city}</span> : null}
    </p>
  );
}
