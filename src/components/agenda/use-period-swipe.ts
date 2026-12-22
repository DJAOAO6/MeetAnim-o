"use client";

import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

/** Le retour du téléphone part du bord : ces pixels lui appartiennent. */
const EDGE_PX = 24;
/** En dessous, on ne sait pas encore si le doigt défile ou tourne la page. */
const DECIDE_PX = 10;
/** Doigt posé plus longtemps : c'est un appui long sur un rendez-vous, pas un glissement. */
const HOLD_MS = 450;
const OUT_MS = 120;
const IN_MS = 180;

/**
 * Glisser vers la gauche ou la droite : période suivante ou précédente
 * (chantier téléphone et tablette, lot 2). Les éléments `.swipe-follow` de la
 * zone suivent le doigt par une variable CSS, sans rendu React. Un geste en
 * diagonale reste un défilement ; chaque glissement a son bouton (bande des
 * jours, calendrier du mois).
 *
 * La zone porte `regionRef`, la classe `swipe-region` et, en `onPointerDown`,
 * la fonction rendue ici.
 */
export function usePeriodSwipe<T extends HTMLElement>(regionRef: RefObject<T | null>, shift: (delta: 1 | -1) => void) {
  const shiftRef = useRef(shift);
  useEffect(() => { shiftRef.current = shift; });
  const cleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanupRef.current?.(), []);

  function place(x: number | null, ms = 0) {
    const style = regionRef.current?.style;
    if (!style) return;
    if (x === null) {
      style.removeProperty("--swipe-x");
      style.removeProperty("--swipe-ms");
      return;
    }
    style.setProperty("--swipe-ms", `${ms}ms`);
    style.setProperty("--swipe-x", `${x}px`);
  }

  function settle(delta: 1 | -1 | 0, width: number) {
    if (delta === 0) {
      place(0, IN_MS);
      const timer = window.setTimeout(() => place(null), IN_MS);
      cleanupRef.current = () => { window.clearTimeout(timer); place(null); };
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      place(null);
      shiftRef.current(delta);
      return;
    }
    const timers: number[] = [];
    let frame = 0;
    // Interrompu par un nouveau geste : la période change quand même.
    let shifted = false;
    const change = () => { if (!shifted) { shifted = true; shiftRef.current(delta); } };
    place(-delta * width, OUT_MS);
    timers.push(window.setTimeout(() => {
      change();
      place(delta * width * 0.35);
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => place(0, IN_MS)); });
      timers.push(window.setTimeout(() => place(null), IN_MS + 60));
    }, OUT_MS));
    cleanupRef.current = () => { timers.forEach((timer) => window.clearTimeout(timer)); cancelAnimationFrame(frame); place(null); change(); };
  }

  return function onPointerDown(event: ReactPointerEvent<T>) {
    const region = regionRef.current;
    if (!region || event.pointerType === "mouse" || !event.isPrimary) return;
    const target = event.target as Element;
    // Une zone dans la zone (la bande des jours) répond seule ; une poignée se tire.
    if (target.closest(".swipe-region") !== region || target.closest("[data-resize-handle]")) return;
    const { clientX: startX, clientY: startY, pointerId, timeStamp: startTime } = event;
    if (startX < EDGE_PX || startX > window.innerWidth - EDGE_PX) return;

    let following = false;
    let distance = 0;
    const controller = new AbortController();
    const { signal } = controller;

    window.addEventListener("pointermove", (move) => {
      if (move.pointerId !== pointerId) return;
      const dx = move.clientX - startX;
      const dy = move.clientY - startY;
      if (!following) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE_PX) return;
        if (Math.abs(dx) < 1.5 * Math.abs(dy) || move.timeStamp - startTime > HOLD_MS) { controller.abort(); return; }
        following = true;
        // Le glissement précédent se termine seul ; il ne cède qu'à un nouveau
        // glissement, sinon un simple appui verrait sa cible bouger.
        cleanupRef.current?.();
        cleanupRef.current = null;
      }
      distance = dx;
      place(dx);
    }, { signal });
    // Un second doigt : on agrandit la page, on ne la tourne pas.
    window.addEventListener("pointerdown", (down) => { if (down.pointerId === pointerId) return; controller.abort(); if (following) settle(0, 0); }, { signal });
    window.addEventListener("pointerup", (up) => {
      if (up.pointerId !== pointerId) return;
      controller.abort();
      if (!following) return;
      const width = region.clientWidth;
      const speed = Math.abs(distance) / Math.max(1, up.timeStamp - startTime);
      const far = Math.abs(distance) > width * 0.25 || (Math.abs(distance) > 40 && speed > 0.4);
      settle(!far ? 0 : distance < 0 ? 1 : -1, width);
    }, { signal });
    window.addEventListener("pointercancel", (cancel) => {
      if (cancel.pointerId !== pointerId) return;
      controller.abort();
      if (following) settle(0, 0);
    }, { signal });
  };
}
