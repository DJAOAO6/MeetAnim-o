"use client";

import type { DayCopy } from "@/lib/offline/day-copy";

/**
 * Où vit la copie : la base du navigateur (IndexedDB). Mêmes noms dans
 * public/ma-journee.html, qui la relit sans le logiciel.
 */
const DATABASE = "1002pattes-ma-journee";
const STORE = "copie";
const KEY = "journee";
/** Compte qui a activé l'option sur cet appareil. Pas de donnée de client ici. */
const OWNER_KEY = "1002pattes:ma-journee";
const WORKER_URL = "/ma-journee-sw.js";
/** Le service worker ne voit que l'espace professionnel, jamais la réservation. */
const WORKER_SCOPE = "/dashboard";

export type DayCopyState = {
  /** Compte qui a activé l'option ; null : coupée. */
  owner: string | null;
  copiedAt: string | null;
  failed: boolean;
  /** Fonction retirée depuis le serveur (OFFLINE_DAY=off). */
  disabled: boolean;
};

const OFF: DayCopyState = { owner: null, copiedAt: null, failed: false, disabled: false };
let state: DayCopyState | null = null;
const listeners = new Set<() => void>();

function readOwner(): string | null {
  try { return window.localStorage.getItem(OWNER_KEY); } catch { return null; }
}
export function dayCopyState(): DayCopyState {
  state ??= { ...OFF, owner: readOwner() };
  return state;
}
export const serverDayCopyState = () => OFF;
export function subscribeDayCopy(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function setState(patch: Partial<DayCopyState>) {
  state = { ...dayCopyState(), ...patch };
  listeners.forEach((listener) => listener());
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(run: (store: IDBObjectStore) => void): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, "readwrite");
      run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve();
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

// Une écriture à la fois : un effacement demandé pendant une copie passe après elle.
let queue: Promise<unknown> = Promise.resolve();
function enqueue(task: () => Promise<void>): Promise<void> {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

/** Garde la copie et de quoi l'ouvrir sans réseau. Sans effet si l'option n'est pas à ce compte. */
export function saveDayCopy(copy: DayCopy): Promise<void> {
  return enqueue(async () => {
    if (readOwner() !== copy.owner) return;
    try {
      if (!("serviceWorker" in navigator)) throw new Error("service worker absent");
      await navigator.serviceWorker.register(WORKER_URL, { scope: WORKER_SCOPE, updateViaCache: "none" });
      // L'option a pu être coupée entre-temps, dans un autre onglet.
      if (readOwner() !== copy.owner) return;
      await withStore((store) => { store.put(copy, KEY); });
      setState({ copiedAt: copy.copiedAt, failed: false });
    } catch {
      setState({ failed: true });
    }
  });
}

/** Efface les rendez-vous gardés. L'option, elle, reste à son compte. */
export function clearDayCopy(): Promise<void> {
  return enqueue(async () => {
    if (state) setState({ copiedAt: null });
    try { await withStore((store) => { store.clear(); }); } catch { /* pas de stockage : rien n'y est gardé */ }
  });
}

export function turnDayCopyOn(owner: string) {
  try {
    window.localStorage.setItem(OWNER_KEY, owner);
    setState({ owner, copiedAt: null, failed: false });
  } catch {
    setState({ failed: true });
  }
}

/** Option coupée, ou autre compte : plus de copie, plus de service worker. */
export async function turnDayCopyOff(): Promise<void> {
  try { window.localStorage.removeItem(OWNER_KEY); } catch { /* rien à retirer */ }
  setState({ owner: null, failed: false });
  await clearDayCopy();
  try {
    const registration = await navigator.serviceWorker?.getRegistration(WORKER_SCOPE);
    await registration?.unregister();
    for (const name of await caches.keys()) if (name.startsWith("ma-journee-")) await caches.delete(name);
  } catch { /* navigateur sans service worker */ }
}

export function disableDayCopy() {
  if (!dayCopyState().disabled) setState({ disabled: true });
}
