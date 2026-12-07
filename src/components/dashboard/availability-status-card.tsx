"use client";

import { Building2, House, type LucideIcon } from "lucide-react";
import { useAvailabilityState } from "@/components/availability/availability-state-provider";
import { DashboardCard, dashboardHeaderButtonClassName } from "@/components/dashboard/dashboard-card";
import { Icon } from "@/components/ui/icon";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { availabilityStatus, daySlotsFor, formatClosurePeriod, formatHour, type AvailabilityMode } from "@/lib/availability-status";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";

/** « HH:MM », comparable aux créneaux enregistrés. */
function currentTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

type TileState = { open: boolean; detail: string };

const modeMeta: Record<AvailabilityMode, { name: string; icon: LucideIcon }> = {
  cabinet: { name: "Cabinet", icon: Building2 },
  home: { name: "Domicile", icon: House },
};

/**
 * « Disponibilités du jour » sur l'accueil (demande de Loïc, 7 décembre
 * 2026) : une tuile par mode exercé, ouvert ou fermé, avec les horaires du
 * jour. Remplace la phrase sous le bonjour. Les données sont celles du
 * gestionnaire de disponibilités ; les modes que le praticien n'exerce pas
 * n'ont pas de tuile.
 */
export function AvailabilityStatusCard() {
  const { cabinetAvailable, homeAvailable, practiceMode, availability, manage } = useAvailabilityState();
  const mounted = useHasMounted();
  const modes: AvailabilityMode[] = [
    ...(hasCabinet(practiceMode) ? (["cabinet"] as const) : []),
    ...(visitsHomes(practiceMode) ? (["home"] as const) : []),
  ];
  if (modes.length === 0) return null;

  function stateOf(mode: AvailabilityMode): TileState {
    const status = availabilityStatus(mode, mode === "cabinet" ? cabinetAvailable : homeAvailable, availability);
    if (status.kind === "closed") return { open: false, detail: "Réservations en ligne désactivées" };
    if (status.kind === "closing") return { open: false, detail: `Fermeture exceptionnelle ${formatClosurePeriod(status.closure)}` };
    const slots = daySlotsFor(availability, mode);
    // Une fermeture programmée reste annoncée : on la prépare souvent la veille.
    const note = status.kind === "scheduled" ? ` · fermeture prévue ${formatClosurePeriod(status.closure)}` : "";
    // Vert seulement si l'on peut encore recevoir aujourd'hui (retour de
    // Loïc : un jour sans créneau, ou terminé, restait affiché « Ouvert »).
    if (slots.length === 0) return { open: false, detail: `Pas de créneau aujourd’hui${note}` };
    const start = formatHour(slots[0].start);
    const end = formatHour(slots[slots.length - 1].end);
    // L'heure n'est lue qu'après montage : le serveur ne connaît pas celle du navigateur.
    if (mounted && currentTime() >= slots[slots.length - 1].end) return { open: false, detail: `Terminé pour aujourd’hui (${start} – ${end})${note}` };
    return { open: true, detail: `Aujourd’hui de ${start} à ${end}${note}` };
  }

  const states = modes.map((mode) => ({ mode, ...stateOf(mode) }));

  return (
    <div data-testid="dashboard-availability">
      {/* Téléphone (lot 3, A12) : une seule ligne, l'état de chaque mode et
          « Gérer » ; le détail des horaires est à un appui. */}
      <div className="flex min-h-12 items-center gap-x-4 gap-y-1 rounded-xl border border-animeo-border bg-animeo-surface px-4 py-2 text-sm md:hidden">
        <span className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1">
          {states.map((state) => (
            <span key={state.mode} className="flex items-center gap-1.5 text-animeo-dark">
              <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${state.open ? "bg-emerald-500" : "bg-red-500"}`} />
              {modeMeta[state.mode].name} {state.open ? "ouvert" : "fermé"}
            </span>
          ))}
        </span>
        <button type="button" onClick={() => manage(modes[0])} className="-mr-2 min-h-11 shrink-0 rounded-lg px-2 font-semibold text-animeo hover:bg-animeo-soft">Gérer</button>
      </div>
      <div className="max-md:hidden">
      <DashboardCard
        title="Disponibilités du jour"
        icon="clock"
        action={(
          <ManageButton onClick={() => manage(modes[0])} className="" />
        )}
      >
        <ul className={`grid gap-3 ${modes.length > 1 ? "sm:grid-cols-2" : ""}`}>
          {states.map((state) => (
            <AvailabilityTile key={state.mode} {...state} />
          ))}
        </ul>
        {/* Sur téléphone, le bouton passe sous les tuiles : à droite du titre,
            il le coupait (« Disponibi… »). */}
      </DashboardCard>
      </div>
    </div>
  );
}

function ManageButton({ onClick, className }: { onClick: () => void; className: string }) {
  return (
    <button type="button" onClick={onClick} className={`${dashboardHeaderButtonClassName} ${className}`}>
      <Icon name="clock" className="h-4 w-4 text-animeo-muted" />
      Gérer les disponibilités
    </button>
  );
}

/** Une tuile : le mode, son état (toujours écrit, jamais la couleur seule), le détail. */
export function AvailabilityTile({ mode, open, detail }: { mode: AvailabilityMode } & TileState) {
  const { name, icon: ModeIcon } = modeMeta[mode];
  return (
    <li data-mode={mode} data-open={open} className="flex items-center gap-3 rounded-lg border border-animeo-border-soft p-3">
      <span
        aria-hidden="true"
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
          open
            ? "bg-emerald-500/12 text-emerald-700 [[data-theme=dark]_&]:text-emerald-300"
            : "bg-red-500/12 text-red-700 [[data-theme=dark]_&]:text-red-300"
        }`}
      >
        <ModeIcon className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-animeo-dark">{name}</h3>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${
              open
                ? "bg-emerald-500/12 text-emerald-800 [[data-theme=dark]_&]:text-emerald-200"
                : "bg-red-500/12 text-red-800 [[data-theme=dark]_&]:text-red-200"
            }`}
          >
            <span aria-hidden="true" className="relative flex h-2 w-2">
              {open ? <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-60 motion-safe:animate-ping [animation-duration:2s]" /> : null}
              <span className={`relative inline-flex h-2 w-2 rounded-full ${open ? "bg-emerald-500" : "bg-red-500"}`} />
            </span>
            {open ? "Ouvert" : "Fermé"}
          </span>
        </div>
        <p className="mt-0.5 text-sm text-animeo-muted">{detail}</p>
      </div>
    </li>
  );
}
