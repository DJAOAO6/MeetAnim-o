"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useOverlayHistory } from "@/lib/overlay-history";

/** En dessous, c'est la barre d'adresse qui se replie, pas un clavier. */
const KEYBOARD_MIN_HEIGHT = 150;
const TEXT_FIELD = 'textarea, select, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"], [type="color"], [type="file"])';

/**
 * Ce que le téléphone et la tablette ont en propre : le geste retour, et le
 * clavier à l'écran. Clavier ouvert, `data-keyboard` sur <html> efface la
 * barre du bas et le « + » (globals.css) : ils se posaient sur la saisie.
 */
export function HandheldRuntime() {
  useOverlayHistory(usePathname());

  useEffect(() => {
    const viewport = window.visualViewport;
    let width = window.innerWidth;
    let fullHeight = viewport?.height ?? window.innerHeight;
    function update() {
      const height = viewport?.height ?? window.innerHeight;
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        fullHeight = height;
      }
      fullHeight = Math.max(fullHeight, height);
      const typing = document.activeElement?.matches(TEXT_FIELD) ?? false;
      document.documentElement.toggleAttribute("data-keyboard", typing && fullHeight - height > KEYBOARD_MIN_HEIGHT);
    }
    const target: EventTarget = viewport ?? window;
    target.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      target.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      document.documentElement.removeAttribute("data-keyboard");
    };
  }, []);

  return null;
}
