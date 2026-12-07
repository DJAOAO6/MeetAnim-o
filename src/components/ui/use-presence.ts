"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Durée de la sortie la plus longue (globals.css, [data-closing]). */
export const CLOSING_MS = 180;

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Garde un élément monté le temps de son animation de fermeture : `open`
 * passe à faux, l'élément reste affiché avec `closing` (→ data-closing) puis
 * disparaît. Pour un menu dont le parent pilote `open`.
 */
export function usePresence(open: boolean, duration = CLOSING_MS) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  if (open && (!mounted || closing)) {
    // Réouvert pendant la sortie : on reprend tout de suite.
    setMounted(true);
    setClosing(false);
  }
  if (!open && mounted && !closing) {
    if (reducedMotion()) setMounted(false);
    else setClosing(true);
  }
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(() => { setMounted(false); setClosing(false); }, duration);
    return () => window.clearTimeout(timer);
  }, [closing, duration]);
  return { mounted, closing };
}

/**
 * Pour une fenêtre que son parent démonte à la fermeture : `close()` joue la
 * sortie puis appelle `onClose`. Les fermetures décidées ailleurs (un
 * enregistrement, par exemple) restent immédiates.
 */
export function useClosingTransition(onClose: () => void, duration = CLOSING_MS) {
  const [closing, setClosing] = useState(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const close = useCallback(() => {
    if (reducedMotion()) { onCloseRef.current(); return; }
    setClosing(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onCloseRef.current(), duration);
  }, [duration]);
  return { closing, close };
}
