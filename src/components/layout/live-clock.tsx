"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { useHasMounted } from "@/components/ui/use-has-mounted";

const dateFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const timeFormatter = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

/**
 * La date et l'heure, en texte simple dans la barre du haut (refonte de
 * l'accueil, 2026-12-08 ; avant : une petite carte à gauche de la recherche).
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

  if (!mounted) {
    // Même gabarit avant le montage : la recherche voisine ne se décale pas
    // quand l'heure apparaît (chantier 1, stabilité visuelle).
    return (
      <p aria-hidden="true" className="invisible hidden shrink-0 items-center gap-2 text-sm lg:flex">
        <Clock className="h-4 w-4" />
        <span>Mer. 16 déc.</span>
        <span className="font-semibold tabular-nums">00:00</span>
      </p>
    );
  }
  const date = dateFormatter.format(now);

  return (
    <p className="hidden shrink-0 items-center gap-2 text-sm text-animeo-text lg:flex" data-testid="live-clock">
      <Clock aria-hidden="true" className="h-4 w-4 text-animeo-muted" />
      <span>{date.charAt(0).toLocaleUpperCase("fr-FR") + date.slice(1)}</span>
      <time dateTime={now.toISOString()} className="font-semibold tabular-nums text-animeo-dark">{timeFormatter.format(now)}</time>
    </p>
  );
}
