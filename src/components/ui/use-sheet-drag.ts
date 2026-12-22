"use client";

import { useRef, type PointerEvent, type RefObject } from "react";

/** Au-delà, ou lancé assez vite, la feuille se ferme ; sinon elle remonte. */
const CLOSE_DISTANCE = 90;
const CLOSE_SPEED = 0.5;

/**
 * Tirer une feuille du bas par sa poignée. La feuille suit le doigt sans
 * passer par React : `style.transform` seul, rien ne se redessine.
 */
export function useSheetDrag(sheetRef: RefObject<HTMLElement | null>, close: () => void) {
  const start = useRef<{ y: number; time: number } | null>(null);
  // Un appui ferme ; un tiré trop court, lui, laisse la feuille ouverte.
  const dragged = useRef(false);

  function move(distance: number, animated: boolean) {
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.style.transition = animated ? "transform 160ms ease-out" : "none";
    sheet.style.transform = distance > 0 ? `translateY(${distance}px)` : "";
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      start.current = { y: event.clientY, time: event.timeStamp };
      dragged.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (!start.current) return;
      const distance = event.clientY - start.current.y;
      if (Math.abs(distance) > 8) dragged.current = true;
      if (dragged.current) move(Math.max(0, distance), false);
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      if (!start.current) return;
      const distance = event.clientY - start.current.y;
      const speed = distance / Math.max(1, event.timeStamp - start.current.time);
      start.current = null;
      if (distance > CLOSE_DISTANCE || (distance > 24 && speed > CLOSE_SPEED)) close();
      else if (dragged.current) move(0, true);
    },
    onClick() {
      if (!dragged.current) close();
    },
    onPointerCancel() {
      start.current = null;
      move(0, true);
    },
  };
}
