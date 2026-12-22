"use client";

import { useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from "react";

const CLOSE_PX = 90;
const EXPAND_PX = 40;
const FAST = 0.5;

/**
 * Feuille du bas à deux hauteurs (chantier téléphone et tablette, lot 2) :
 * tirée vers le haut, elle montre tout ; vers le bas, elle se ferme. Repliée,
 * on la tire de partout ; dépliée, son contenu défile et seuls son haut et sa
 * poignée la tirent (`data-sheet-grip`). La poignée est aussi un bouton.
 */
export function useBottomSheet(sheetRef: RefObject<HTMLElement | null>, close: () => void) {
  const [expanded, setExpanded] = useState(false);
  const dragged = useRef(false);

  function move(distance: number, animated: boolean) {
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.style.transition = animated ? "transform 160ms ease-out" : "none";
    // Vers le haut, la feuille résiste : elle ne quitte jamais le bas.
    sheet.style.transform = distance ? `translateY(${distance > 0 ? distance : distance * 0.15}px)` : "";
  }

  return {
    expanded,
    toggle() {
      const body = sheetRef.current?.querySelector<HTMLElement>("[data-sheet-body]");
      if (!expanded && body && body.scrollHeight > body.clientHeight + 4) setExpanded(true);
      else close();
    },
    sheetProps: {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        dragged.current = false;
        if (!event.isPrimary || (expanded && !(event.target as Element).closest("[data-sheet-grip]"))) return;
        const { clientY, pointerId, timeStamp } = event;
        const controller = new AbortController();
        const { signal } = controller;
        window.addEventListener("pointermove", (moveEvent) => {
          if (moveEvent.pointerId !== pointerId) return;
          const distance = moveEvent.clientY - clientY;
          if (Math.abs(distance) > 8) dragged.current = true;
          if (dragged.current) move(distance, false);
        }, { signal });
        window.addEventListener("pointerup", (up) => {
          if (up.pointerId !== pointerId) return;
          controller.abort();
          if (!dragged.current) return;
          const distance = up.clientY - clientY;
          const speed = Math.abs(distance) / Math.max(1, up.timeStamp - timeStamp);
          if (distance > CLOSE_PX || (distance > 24 && speed > FAST)) { close(); return; }
          if (distance < -EXPAND_PX || (distance < -16 && speed > FAST)) setExpanded(true);
          move(0, true);
        }, { signal });
        window.addEventListener("pointercancel", () => { controller.abort(); move(0, true); }, { signal });
      },
      /** Un tiré qui finit sur un bouton ne l'actionne pas. */
      onClickCapture(event: MouseEvent<HTMLElement>) {
        // detail 0 : actionné au clavier, pas au doigt.
        if (!dragged.current || event.detail === 0) return;
        dragged.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
    },
  };
}
