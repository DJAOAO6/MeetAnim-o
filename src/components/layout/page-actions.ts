"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

/**
 * Ce que la page affichée ajoute au « + » du téléphone et de la tablette
 * (DESIGN.md §7). La page déclare ses actions, le « + » les montre : une
 * action sans droit, ou dont le module est fermé, n'est pas déclarée, donc
 * pas affichée. Un seul endroit décide, celui qui sait faire.
 *
 * `appointment` est réservé : il remplace « Nouveau rendez-vous » par la
 * version de la page (le jour affiché dans l'agenda, le client de la fiche).
 */
export type PageAction = { id: string; label: string; icon?: ReactNode; run: () => void };

const EMPTY: PageAction[] = [];
let registered = new Map<symbol, PageAction[]>();
let snapshot: PageAction[] = EMPTY;
const listeners = new Set<() => void>();

function publish(next: Map<symbol, PageAction[]>) {
  registered = next;
  snapshot = registered.size === 0 ? EMPTY : [...registered.values()].flat();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Actions de la page, de la plus fréquente à la moins fréquente. */
export function usePageActions(actions: PageAction[]) {
  const latest = useRef(actions);
  useEffect(() => { latest.current = actions; });
  // Republié seulement quand la liste change de sens, pas à chaque rendu.
  const signature = actions.map((action) => `${action.id}:${action.label}`).join("|");
  useEffect(() => {
    const key = Symbol("page-actions");
    const entries = latest.current.map((action) => ({
      ...action,
      run: () => latest.current.find((current) => current.id === action.id)?.run(),
    }));
    publish(new Map(registered).set(key, entries));
    return () => {
      const next = new Map(registered);
      next.delete(key);
      publish(next);
    };
  }, [signature]);
}

export function useRegisteredPageActions(): PageAction[] {
  return useSyncExternalStore(subscribe, () => snapshot, () => EMPTY);
}
