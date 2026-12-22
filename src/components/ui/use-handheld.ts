"use client";

import { useSyncExternalStore } from "react";

/** Même règle que la variante `handheld:` de globals.css. */
const HANDHELD_QUERY = "(max-width: 767.98px), (pointer: coarse)";

/** Tablette au doigt : `md:handheld:`. */
const TABLET_QUERY = "(min-width: 768px) and (pointer: coarse)";

const subscribeTo = (media: string) => (onChange: () => void) => {
  const query = window.matchMedia(media);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const subscribe = subscribeTo(HANDHELD_QUERY);
const subscribeTablet = subscribeTo(TABLET_QUERY);

/**
 * Téléphone, ou tablette au doigt. Faux au rendu du serveur : ce qui peut se
 * dire en CSS passe par `handheld:`, ce crochet ne sert qu'aux gestes et aux
 * contenus qui diffèrent.
 */
export function useHandheld(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(HANDHELD_QUERY).matches, () => false);
}

/** Tablette au doigt, où deux colonnes tiennent côte à côte. */
export function useTablet(): boolean {
  return useSyncExternalStore(subscribeTablet, () => window.matchMedia(TABLET_QUERY).matches, () => false);
}
