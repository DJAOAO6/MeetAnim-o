"use client";

import { usePathname } from "next/navigation";

const LIST_PATH = "/dashboard/clients";
/** Pages voisines qui ne sont pas des fiches. */
const OTHER_PAGES = new Set(["doublons", "documents-conserves", "lieux"]);

/** Fiche affichée d'après l'adresse ; null sur la liste, undefined ailleurs. */
export function useOpenedClientId(): string | null | undefined {
  const pathname = usePathname();
  if (pathname === LIST_PATH) return null;
  const id = pathname.startsWith(`${LIST_PATH}/`) ? pathname.slice(LIST_PATH.length + 1).split("/")[0] : "";
  return id && !OTHER_PAGES.has(id) ? id : undefined;
}
