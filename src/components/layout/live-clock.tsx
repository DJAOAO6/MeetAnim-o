"use client";

import { useEffect, useState } from "react";
import { useHasMounted } from "@/components/ui/use-has-mounted";

const dateFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const timeFormatter = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

/**
 * La date et l'heure, dans une petite carte toujours à gauche de la recherche
 * (demande de Loïc, décembre 2026 : retirée en phase 1, elle manquait).
 *
 * Composant à part : la mise à jour minute par minute ne redessine que lui.
 * Rien avant le montage : l'heure du serveur et celle du navigateur ne
 * concorderaient pas. Ce n'est pas une région vivante : un lecteur d'écran
 * n'a pas à entendre l'heure changer chaque minute.
 */
export function LiveClock() {
  const mounted = useHasMounted();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    // Calée sur le début de la minute suivante, puis toutes les minutes.
    let interval: number | undefined;
    const timeout = window.setTimeout(() => {
      setNow(new Date());
      interval = window.setInterval(() => setNow(new Date()), 60_000);
    }, 60_000 - (Date.now() % 60_000));
    return () => {
      window.clearTimeout(timeout);
      if (interval) window.clearInterval(interval);
    };
  }, []);

  if (!mounted) return null;
  const date = dateFormatter.format(now);

  return (
    <p className="hidden h-11 shrink-0 items-center gap-2.5 rounded-lg border border-animeo-border bg-animeo-surface px-3 text-sm lg:flex" data-testid="live-clock">
      <span className="text-animeo-text">{date.charAt(0).toLocaleUpperCase("fr-FR") + date.slice(1)}</span>
      <span aria-hidden="true" className="h-4 w-px bg-animeo-border" />
      <time dateTime={now.toISOString()} className="font-semibold tabular-nums text-animeo-dark">{timeFormatter.format(now)}</time>
    </p>
  );
}
