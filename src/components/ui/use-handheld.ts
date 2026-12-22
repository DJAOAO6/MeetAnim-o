"use client";

import { useSyncExternalStore } from "react";

/** Même règle que la variante `handheld:` de globals.css. */
const HANDHELD_QUERY = "(max-width: 767.98px), (pointer: coarse)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(HANDHELD_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Téléphone, ou tablette au doigt. Faux au rendu du serveur : ce qui peut se
 * dire en CSS passe par `handheld:`, ce crochet ne sert qu'aux gestes et aux
 * contenus qui diffèrent.
 */
export function useHandheld(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(HANDHELD_QUERY).matches, () => false);
}
