"use client";

import { useEffect, useRef } from "react";

/**
 * Le retour du téléphone ferme d'abord ce qui est ouvert (chantier téléphone
 * et tablette, lot 1).
 *
 * Chaque fenêtre, feuille ou « + » ouvert pose une étape dans l'historique du
 * navigateur, à la même adresse. Le geste retour la retire, et ferme la
 * couche du dessus au lieu de quitter la page.
 *
 * Une fermeture par la croix ne revient PAS en arrière : un retour pendant
 * qu'une nouvelle page se charge (« Client créé » puis sa fiche) annulerait
 * ce chargement. L'étape reste, inutile, et resservira à la prochaine
 * ouverture ; si le geste retour la rencontre sans rien d'ouvert, on
 * continue d'un cran pour qu'il ne paraisse jamais sans effet.
 *
 * Rien de tout cela à la souris : sur ordinateur, « Précédent » garde son
 * sens habituel.
 */
const STATE_KEY = "__overlayDepth";
const HANDHELD_QUERY = "(max-width: 767.98px), (pointer: coarse)";
/** Le temps qu'une fenêtre s'efface, ou demande si l'on veut vraiment quitter. */
const SETTLE_MS = 400;

type Layer = { close: () => void };

const layers: Layer[] = [];
let enabled = false;
let depth = 0;
let path = "";

function stateDepth(): number {
  const value = (window.history.state as Record<string, unknown> | null)?.[STATE_KEY];
  return typeof value === "number" ? value : 0;
}

/** Autant d'étapes que de couches ouvertes. L'état de Next est recopié : il reconnaît ses propres étapes. */
function ensureSteps() {
  if (!enabled || layers.length === 0 || !window.matchMedia(HANDHELD_QUERY).matches) return;
  path = window.location.pathname;
  depth = stateDepth();
  while (depth < layers.length) {
    depth += 1;
    window.history.pushState({ ...window.history.state, [STATE_KEY]: depth }, "");
  }
}

function handlePopState() {
  const previous = depth;
  depth = stateDepth();
  if (window.location.pathname !== path) {
    path = window.location.pathname;
    return;
  }
  const top = layers.at(-1);
  if (depth > previous || (depth === previous && !top)) return;
  if (top) {
    // Le navigateur rétablit la position de l'étape précédente : la page ne doit pas bouger.
    const y = window.scrollY;
    top.close();
    requestAnimationFrame(() => requestAnimationFrame(() => { if (window.location.pathname === path) window.scrollTo(0, y); }));
    // Fermeture refusée (saisie non enregistrée) : la fenêtre garde son étape.
    window.setTimeout(ensureSteps, SETTLE_MS);
    return;
  }
  window.history.go(-(depth + 1));
}

/** Monté une fois, dans l'espace professionnel seulement : la réservation publique garde son retour. */
export function useOverlayHistory(pathname: string) {
  useEffect(() => {
    enabled = true;
    window.addEventListener("popstate", handlePopState);
    return () => {
      enabled = false;
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);
  useEffect(() => {
    path = window.location.pathname;
    depth = stateDepth();
  }, [pathname]);
}

/** Le retour du téléphone appelle `close` tant que `active` est vrai. */
export function useBackToClose(close: () => void, active = true) {
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });
  useEffect(() => {
    if (!active) return;
    const layer: Layer = { close: () => closeRef.current() };
    layers.push(layer);
    ensureSteps();
    return () => {
      const index = layers.indexOf(layer);
      if (index >= 0) layers.splice(index, 1);
    };
  }, [active]);
}
