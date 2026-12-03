"use client";

import Image from "next/image";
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

      <section className="relative flex min-h-[8.5rem] items-end justify-between overflow-hidden rounded-[calc(var(--theme-card-radius)+6px)] border border-animeo-border bg-animeo-surface">
        <div className="relative z-10 flex min-w-0 flex-col gap-1.5 self-center p-[var(--dashboard-card-padding)]">
          <h1 className="text-2xl font-black leading-tight tracking-tight text-animeo-dark sm:text-[30px]">
            Bonjour {user?.firstName ?? ""}
          </h1>
          <p className="text-sm text-animeo-muted sm:text-base">
            <span className="first-letter:uppercase inline-block">{mounted ? todayFormat.format(new Date()) : "Aujourd’hui"}</span>
            {summary ? (
              <>
                <span aria-hidden="true"> · </span>
                <span data-testid="dashboard-availability">{summary.text}</span>
                {" "}
                <button
                  type="button"
                  onClick={summary.manage}
                  // Cible de 44 px au doigt sans agrandir la ligne : les marges
                  // négatives rendent la place prise en hauteur.
                  className="font-extrabold text-animeo underline-offset-4 hover:underline max-sm:-my-3 max-sm:inline-flex max-sm:min-h-11 max-sm:min-w-11 max-sm:items-center max-sm:justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo"
                >
                  Gérer<span className="sr-only"> les disponibilités</span>
                </button>
              </>
            ) : null}
          </p>
          <div className="mt-3 md:hidden">
            <Button type="button" onClick={() => openNewAppointment()} icon={<Icon name="calendarPlus" className="h-4.5 w-4.5" />} className="w-full sm:w-auto">
              Nouveau rendez-vous
            </Button>
          </div>
        </div>

        {/* Décoratif, et seulement quand il y a la place : sur téléphone il
            prendrait la largeur du texte. */}
        <div aria-hidden="true" className="pointer-events-none hidden shrink-0 self-end pr-4 lg:block">
          <Image src="/illustrations/animals-group.webp" alt="" width={320} height={140} priority className="h-[140px] w-auto object-contain object-bottom" />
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
