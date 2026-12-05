"use client";

import { useAppointments } from "@/components/appointments/appointments-context";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { useAvailabilityState } from "@/components/availability/availability-state-provider";
import { HeaderActions } from "@/components/layout/header-actions";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { availabilityStatus, daySlotsFor, formatClosurePeriod, formatHour, type AvailabilityMode } from "@/lib/availability-status";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";

const todayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/**
 * En-tête du tableau de bord : la ligne d'actions partagée, puis le bonjour.
 *
 * Refonte de décembre 2026 (piste E1) : le bandeau ne porte plus de slogan
 * ni de boutons. Il dit ce que l'on vient chercher le matin — quel jour on
 * est, et si les clients peuvent réserver — en une ligne, et rend la place au
 * planning du jour juste dessous. L'état d'ouverture y remplace les deux
 * cartes d'ouverture, qui restent disponibles comme blocs.
 *
 * « Nouveau rendez-vous » est dans les boutons flottants sur ordinateur ; sur
 * téléphone, où ils sont masqués, il reste ici.
 */
export function DashboardHeader() {
  const user = useCurrentUser();
  const { openNewAppointment } = useAppointments();
  // La date du jour dépend du fuseau du navigateur : elle n'est écrite
  // qu'après montage, pour que le rendu serveur et le navigateur concordent.
  const mounted = useHasMounted();
  const summary = useAvailabilitySummary();

  return (
    <header className="mb-[var(--dashboard-gap)]">
      <div className="mb-[var(--dashboard-card-gap)] hidden justify-end md:flex">
        <HeaderActions />
      </div>

      {/* Version sobre (décembre 2026) : le bonjour sans cadre ni
          illustration. La date est dans la carte date et heure, en haut à
          droite ; sur téléphone, où cette carte n'est pas, elle reste ici. */}
      <section className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-animeo-dark">
          Bonjour {user?.firstName ?? ""}
        </h1>
        {/* La date sur sa propre ligne, sur téléphone seulement : sur
            ordinateur, la petite carte de l'en-tête la donne déjà. */}
        <p className="text-sm text-animeo-muted first-letter:uppercase md:hidden">{mounted ? todayFormat.format(new Date()) : "Aujourd’hui"}</p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm text-animeo-muted">
          {summary ? (
            <>
              <span data-testid="dashboard-availability" className="first-letter:uppercase">{summary.text}</span>
              <button
                type="button"
                onClick={summary.manage}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-sm font-medium text-animeo-dark transition hover:bg-animeo-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark lg:min-h-8"
              >
                <Icon name="clock" className="h-4 w-4 text-animeo-muted" />
                Gérer les disponibilités
              </button>
            </>
          ) : null}
        </p>
        <div className="mt-2 md:hidden">
          <Button type="button" onClick={() => openNewAppointment()} icon={<Icon name="calendarPlus" className="h-4.5 w-4.5" />} className="w-full sm:w-auto">
            Nouveau rendez-vous
          </Button>
        </div>
      </section>
    </header>
  );
}

/**
 * L'état d'ouverture en une phrase : « cabinet et domicile ouverts de 09h00 à
 * 19h00 », « cabinet ouvert de 09h00 à 12h00 (fermeture prévue du 10 au
 * 17 déc.), domicile fermé aux réservations ». Les modes que le praticien
 * n'exerce pas ne sont pas mentionnés. Une fermeture programmée est annoncée :
 * c'est ce que les cartes d'ouverture rappelaient, et le bonjour les remplace.
 * Le reste (créneaux, ouvertures exceptionnelles) est dans le gestionnaire, à
 * un clic.
 */
function useAvailabilitySummary(): { text: string; manage: () => void } | null {
  const { cabinetAvailable, homeAvailable, practiceMode, availability, manage } = useAvailabilityState();
  const modes: AvailabilityMode[] = [
    ...(hasCabinet(practiceMode) ? (["cabinet"] as const) : []),
    ...(visitsHomes(practiceMode) ? (["home"] as const) : []),
  ];
  if (modes.length === 0) return null;

  const names: Record<AvailabilityMode, string> = { cabinet: "cabinet", home: "domicile" };
  // [état au singulier, état au pluriel] : le pluriel sert quand les deux
  // modes disent la même chose et tiennent en une phrase.
  const states = modes.map((mode): { mode: AvailabilityMode; one: string; both: string } => {
    const status = availabilityStatus(mode, mode === "cabinet" ? cabinetAvailable : homeAvailable, availability);
    const slots = daySlotsFor(availability, mode);
    if (status.kind === "closed") return { mode, one: "fermé aux réservations", both: "fermés aux réservations" };
    if (status.kind === "closing") return { mode, one: "fermé aujourd’hui", both: "fermés aujourd’hui" };
    // La fermeture programmée est annoncée même un jour sans créneau : c'est
    // souvent ce jour-là qu'on prépare la suite.
    const note = status.kind === "scheduled" ? ` (fermeture prévue ${formatClosurePeriod(status.closure)})` : "";
    if (slots.length === 0) return { mode, one: `sans créneau aujourd’hui${note}`, both: `sans créneau aujourd’hui${note}` };
    const hours = `de ${formatHour(slots[0].start)} à ${formatHour(slots[slots.length - 1].end)}`;
    return { mode, one: `ouvert ${hours}${note}`, both: `ouverts ${hours}${note}` };
  });

  const [first, second] = states;
  const text = second && first.one === second.one
    ? `cabinet et domicile ${first.both}.`
    : `${states.map((state) => `${names[state.mode]} ${state.one}`).join(", ")}.`;

  return { text, manage: () => manage(modes[0]) };
}
