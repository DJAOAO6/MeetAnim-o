"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { UpdateNotice } from "@/components/dashboard/update-notice";
import { newItemsSince, type ReleaseNote } from "@/data/release-notes";

const REFRESH_INTERVAL_MS = 60_000;

/**
 * PROMPT-NOTIFICATIONS.md §B3, option 1 (retenue) : rafraîchissement
 * périodique plutôt que SSE/WebSocket — le volume est faible et le besoin
 * est de voir arriver une demande dans la minute, pas à la milliseconde.
 * router.refresh() relance les Server Components (layout + page), ce qui
 * fait remonter des `initialAppointments`/`initialReminders` frais jusqu'à
 * AppointmentsProvider et RemindersProvider (qui s'y resynchronisent).
 * Ne tourne que si l'onglet est visible, pour ne pas solliciter Neon en
 * arrière-plan quand personne ne regarde l'écran.
 *
 * La version est vérifiée avant chaque rafraîchissement : après une mise en
 * ligne, router.refresh() rechargerait toute la page d'office (Next compare
 * les constructions), et une saisie en cours serait perdue. On s'arrête donc
 * là et on propose de recharger. Site injoignable (redémarrage pendant la
 * mise en ligne) : on attend le tour suivant, pour la même raison.
 */
export function DashboardRealtimeRefresh({ version, releaseId }: { version: string | null; releaseId: string | null }) {
  const router = useRouter();
  // Celles de l'onglet : figées à son ouverture.
  const [opened] = useState({ version, releaseId });
  const [update, setUpdate] = useState<{ items: string[] } | null>(null);
  const outdated = update !== null;

  useEffect(() => {
    if (outdated) return;
    let stopped = false;

    async function refreshIfVisible() {
      if (document.visibilityState !== "visible") return;
      if (opened.version) {
        try {
          const response = await fetch("/api/version", { cache: "no-store" });
          if (!response.ok) return;
          const current = (await response.json()) as { version: string | null; notes: ReleaseNote[] };
          if (stopped) return;
          if (current.version !== opened.version) {
            setUpdate({ items: newItemsSince(current.notes ?? [], opened.releaseId) });
            return;
          }
        } catch {
          return;
        }
      }
      if (!stopped) router.refresh();
    }

    const interval = window.setInterval(refreshIfVisible, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      stopped = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [router, opened, outdated]);

  return update ? <UpdateNotice items={update.items} /> : null;
}
