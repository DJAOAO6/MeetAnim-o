"use client";

import { Building2, House, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { useAvailabilityState } from "@/components/availability/availability-state-provider";
import { DashboardCard, dashboardHeaderButtonClassName } from "@/components/dashboard/dashboard-card";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { availabilityStatus, daySlotsFor, formatClosurePeriod, formatHour, type AvailabilityMode } from "@/lib/availability-status";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";

/** « HH:MM », comparable aux créneaux enregistrés. */
function currentTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** « 09:00 » → « 9h00 », comme on l'écrit sur une plaque. */
function hour(value: string): string {
  return formatHour(value).replace(/^0(?=\d)/, "");
}

/**
 * vert : en consultation ; ambre : la journée commence plus tard ou reprend
 * après une pause ; gris : terminée ou sans consultation ; rouge : fermé
 * (réservation désactivée, fermeture exceptionnelle).
 */
type Tone = "green" | "amber" | "grey" | "red";
type TileState = { tone: Tone; badge: string | null; detail: string };

const modeMeta: Record<AvailabilityMode, { name: string; icon: LucideIcon }> = {
  cabinet: { name: "Cabinet", icon: Building2 },
  home: { name: "Domicile", icon: House },
};

const toneClasses: Record<Tone, { tile: string; badge: string; dot: string }> = {
  green: {
    tile: "bg-emerald-500/12 text-emerald-700 [[data-theme=dark]_&]:text-emerald-300",
    badge: "bg-emerald-500/12 text-emerald-800 [[data-theme=dark]_&]:text-emerald-200",
    dot: "bg-emerald-500",
  },
  amber: {
    tile: "bg-amber-500/14 text-amber-700 [[data-theme=dark]_&]:text-amber-300",
    badge: "bg-amber-500/14 text-amber-800 [[data-theme=dark]_&]:text-amber-200",
    dot: "bg-amber-500",
  },
  grey: {
    tile: "bg-animeo-surface-alt text-animeo-muted",
    badge: "bg-animeo-surface-alt text-animeo-text",
    dot: "bg-animeo-subtle",
  },
  red: {
    tile: "bg-red-500/12 text-red-700 [[data-theme=dark]_&]:text-red-300",
    badge: "bg-red-500/12 text-red-800 [[data-theme=dark]_&]:text-red-200",
    dot: "bg-red-500",
  },
};

/**
 * « Disponibilités du jour » sur l'accueil : une tuile par mode exercé. Plus
 * de « Ouvert / Fermé » (refonte de l'accueil, 2026-12-08) : la réservation
 * en ligne reste ouverte en dehors des horaires, seul un réglage la ferme.
 * La tuile dit donc où en est la journée — « Commence à 9h00 », « Disponible
 * jusqu'à 18h00 », « Journée terminée » — et rappelle les
 * horaires. Les modes que le praticien n'exerce pas n'ont pas de tuile.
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
    const slots = daySlotsFor(availability, mode);
    const hours = slots.length > 0 ? `Horaires ${hour(slots[0].start)} – ${hour(slots[slots.length - 1].end)}` : "";
    if (status.kind === "closed") return { tone: "red", badge: "Réservation fermée", detail: ["Réservations en ligne désactivées", hours].filter(Boolean).join(" · ") };
    if (status.kind === "closing") return { tone: "red", badge: "Fermeture exceptionnelle", detail: formatClosurePeriod(status.closure) };
    // Une fermeture programmée reste annoncée : on la prépare souvent la veille.
    const note = status.kind === "scheduled" ? ` · fermeture prévue ${formatClosurePeriod(status.closure)}` : "";
    if (slots.length === 0) return { tone: "grey", badge: "Pas de consultation aujourd’hui", detail: `Réservation en ligne ouverte${note}` };
    const detail = `${hours} · réservation en ligne ouverte${note}`;
    // L'heure n'est lue qu'après montage : le serveur ne connaît pas celle du navigateur.
    if (!mounted) return { tone: "grey", badge: null, detail };
    const now = currentTime();
    if (now < slots[0].start) return { tone: "amber", badge: `Commence à ${hour(slots[0].start)}`, detail };
    const current = slots.find((slot) => slot.start <= now && now < slot.end);
    // « Disponible », pas « En consultation » (recette du 2026-12-15, QA-06) : la
    // tuile suit les horaires, pas les rendez-vous ; à 11 h sans rendez-vous
    // avant 14 h, « En consultation » se lisait comme « occupé ».
    if (current) return { tone: "green", badge: `Disponible jusqu’à ${hour(current.end)}`, detail };
    const next = slots.find((slot) => slot.start > now);
    if (next) return { tone: "amber", badge: `Pause, reprise à ${hour(next.start)}`, detail };
    return { tone: "grey", badge: "Journée terminée", detail };
  }

  const states = modes.map((mode) => ({ mode, ...stateOf(mode) }));

  return (
    <div data-testid="dashboard-availability">
      <DashboardCard
        title="Disponibilités du jour"
        icon="clock"
        action={<ManageButton onClick={() => manage(modes[0])} />}
      >
        <ul className={`grid gap-3 ${modes.length > 1 ? "sm:grid-cols-2" : ""}`}>
          {states.map((state) => (
            <AvailabilityTile key={state.mode} {...state} />
          ))}
        </ul>
      </DashboardCard>
    </div>
  );
}

function ManageButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Gérer les disponibilités" className={dashboardHeaderButtonClassName}>
      <SlidersHorizontal aria-hidden="true" className="h-4 w-4 text-animeo-muted" />
      {/* Sur téléphone, le titre garde sa place : « Gérer » suffit. */}
      <span className="sm:hidden">Gérer</span>
      <span className="max-sm:hidden">Gérer les disponibilités</span>
    </button>
  );
}

/** Une tuile : le mode, où en est sa journée (toujours écrit, jamais la couleur seule), les horaires. */
export function AvailabilityTile({ mode, tone, badge, detail }: { mode: AvailabilityMode } & TileState) {
  const { name, icon: ModeIcon } = modeMeta[mode];
  const classes = toneClasses[tone];
  return (
    <li data-mode={mode} data-tone={tone} className="flex items-center gap-3 rounded-lg border border-animeo-border-soft p-3">
      <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${classes.tile}`}>
        <ModeIcon className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="text-sm font-semibold text-animeo-dark">{name}</h3>
          {badge ? (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${classes.badge}`}>
              <span aria-hidden="true" className="relative flex h-2 w-2">
                {tone === "green" ? <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-60 motion-safe:animate-ping [animation-duration:2s]" /> : null}
                <span className={`relative inline-flex h-2 w-2 rounded-full ${classes.dot}`} />
              </span>
              {badge}
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 text-sm text-animeo-muted">{detail}</p>
      </div>
    </li>
  );
}
