"use client";

import { useCurrentUser } from "@/components/auth/current-user-provider";
import { hasModule } from "@/lib/modules";

/** Le lien vers la carte des clients, seulement si l'espace a la carte et que la position est connue. */
export function useMapLink(href: string | null | undefined): string | null {
  const modules = useCurrentUser()?.modules ?? [];
  return href && hasModule(modules, "TOURS") ? href : null;
}
