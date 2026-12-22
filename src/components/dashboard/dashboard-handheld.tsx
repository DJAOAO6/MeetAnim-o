"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Check, Navigation, Phone, UserRound } from "lucide-react";
import { AgendaEventPopover } from "@/components/agenda/agenda-event-popover";
import { appointmentLabels } from "@/components/appointments/appointment-labels";
import { directionsHref } from "@/components/appointments/appointment-sheet";
import { useAppointments } from "@/components/appointments/appointments-context";
import { RequestExpiryBadge, hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { dateId, referenceDate, relativeDayLabel } from "@/components/dashboard/dashboard-date";
import { NotificationsBell } from "@/components/dashboard/notifications-bell";
import { HandheldPageBar, pageBarButtonClassName } from "@/components/layout/handheld-page-bar";
import { MobileSearchButton } from "@/components/search/header-search";
import { Button } from "@/components/ui/button";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import type { Appointment } from "@/data/appointments";
import type { Reminder } from "@/data/reminders";
import { isSectorVisit } from "@/lib/agenda-aggregation";
import { capitalizeFirst, deNom } from "@/lib/format";
import { toTelHref } from "@/lib/phone";

const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/** Barre de l'accueil au doigt : le bonjour et la date, avec la recherche et la cloche sur la même rangée. */
export function DashboardHandheldBar() {
  const user = useCurrentUser();
  // La date dépend du fuseau du navigateur : écrite après montage.
  const mounted = useHasMounted();
  return (
    <HandheldPageBar className="pl-4">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight text-animeo-dark">Bonjour {user?.firstName ?? ""}</h1>
        <p className="truncate text-[13px] leading-tight text-animeo-muted">{mounted ? capitalizeFirst(dayFormat.format(new Date())) : <>&nbsp;</>}</p>
      </div>
      <MobileSearchButton className={pageBarButtonClassName} />
      <NotificationsBell variant="plain" />
    </HandheldPageBar>
  );
}

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function delayLabel(minutes: number): string {
  if (minutes < 60) return `dans ${minutes} min`;
  return `dans ${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, "0")}` : ""}`;
}

/** Relu chaque minute (« dans 15 min » reste juste) ; null avant montage. */
function useNow(): Date | null {
  const mounted = useHasMounted();
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((value) => value + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return mounted ? new Date() : null;
}

const byTime = (first: Appointment, second: Appointment) => `${first.date} ${first.start}`.localeCompare(`${second.date} ${second.start}`);
const nameOf = (item: { animalName: string; animalSpecies?: string | null }) => `${item.animalName}${item.animalSpecies ? ` · ${item.animalSpecies.toLocaleLowerCase("fr-FR")}` : ""}`;
const cityOf = (appointment: Appointment) => appointment.city || appointment.location;

/**
 * La journée d'un coup d'œil, au doigt (lot 2, maquette validée) : la
 * prochaine visite avec de quoi y aller et appeler, les demandes à traiter,
 * la suite de la journée, puis les relances. Deux colonnes sur tablette. À la
 * souris, les blocs de l'accueil le montrent déjà.
 */
export function DashboardHandheldOverview({ reminders }: { /** null : module fermé, ou bloc masqué par le compte. */ reminders: Reminder[] | null }) {
  const { appointments, saveAppointment, acceptRequest, openManager } = useAppointments();
  const [opened, setOpened] = useState<string | null>(null);
  const now = useNow();
  const today = dateId(referenceDate());
  const nowMinutes = now ? now.getHours() * 60 + now.getMinutes() : 0;

  const confirmed = now ? appointments.filter((item) => item.status === "confirmed" && item.date >= today).sort(byTime) : [];
  const next = confirmed.find((item) => item.date > today || minutesOf(item.start) + item.duration > nowMinutes);
  const later = next?.date === today ? confirmed.filter((item) => item.date === today && item !== next && item.start >= next.start) : [];
  const pending = appointments.filter((item) => item.status === "pending").sort(byTime);
  const due = (reminders ?? []).filter((item) => item.status === "À relancer").sort((first, second) => first.dueDate.localeCompare(second.dueDate));
  const openedAppointment = opened ? appointments.find((item) => item.id === opened) : undefined;

  const when = !next ? "" : next.date > today
    ? relativeDayLabel(next.date) === "Demain" ? "demain" : dayFormat.format(new Date(`${next.date}T12:00:00`))
    : minutesOf(next.start) > nowMinutes ? delayLabel(minutesOf(next.start) - nowMinutes) : "en ce moment";
  const telHref = next?.clientPhone ? toTelHref(next.clientPhone) : null;

  return (
    <div className="mb-[var(--dashboard-gap)] mt-1 hidden grid-cols-1 items-start gap-3 handheld:grid md:grid-cols-2 md:gap-4" data-testid="dashboard-handheld">
      <div className="contents md:grid md:grid-cols-1 md:gap-4">
        <section aria-label="Prochain rendez-vous" className={cardClassName}>
          {next ? (
            <>
              <button type="button" onClick={() => setOpened(next.id)} aria-label={`Voir le rendez-vous ${deNom(next.animalName)} à ${next.start}`} className="block w-full rounded-lg text-left">
                <span className="block text-sm text-animeo-muted">Prochaine visite, {when}</span>
                <span className="mt-1.5 flex items-baseline gap-3">
                  <span className="text-[32px] font-semibold leading-none tabular-nums tracking-tight text-animeo-dark">{next.start}</span>
                  <span className="min-w-0 truncate text-lg font-semibold text-animeo-dark">{nameOf(next)}</span>
                </span>
                <span className="mt-2 block text-[15px] text-animeo-muted [overflow-wrap:anywhere]">{next.clientName}, {next.mode === "home" ? `à domicile, ${cityOf(next)}` : "au cabinet"}</span>
              </button>
              <div className="mt-3.5 grid auto-cols-fr grid-flow-col gap-2">
                {next.mode === "home"
                  ? <a href={directionsHref(next)} target="_blank" rel="noopener noreferrer" className={primaryAction}><Navigation aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />Itinéraire</a>
                  : next.clientId ? <Link href={`/dashboard/clients/${next.clientId}`} className={primaryAction}><UserRound aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />{appointmentLabels.clientRecord}</Link> : null}
                {telHref ? <a href={telHref} className={softAction}><Phone aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />{appointmentLabels.call}</a> : null}
              </div>
            </>
          ) : (
            // La place est gardée avant montage : rien ne saute à l'arrivée de l'heure.
            <p className={`text-[15px] text-animeo-muted ${now ? "" : "min-h-[8.5rem]"}`}>{now ? "Aucun rendez-vous à venir." : ""}</p>
          )}
        </section>

        {later.length > 0 ? (
          <Block title="Suite de la journée" className="max-md:order-3">
            {later.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => setOpened(item.id)} aria-label={`Voir le rendez-vous ${deNom(item.animalName)} à ${item.start}`} className={rowClassName}>
                  <span className="w-12 shrink-0 text-[15px] font-semibold tabular-nums text-animeo-dark">{item.start}</span>
                  <span aria-hidden="true" className={`h-8 w-2 shrink-0 rounded-full ${isSectorVisit(item) ? "bg-place-sector-solid" : item.mode === "home" ? "bg-place-home-solid" : "bg-place-cabinet-solid"}`} />
                  <RowText name={nameOf(item)} detail={item.mode === "home" ? `Domicile, ${cityOf(item)}` : "Cabinet"} />
                </button>
              </li>
            ))}
          </Block>
        ) : null}

        {due.length > 0 ? (
          <Block
            title="Relances à envoyer"
            className="max-md:order-4"
            action={due.length > 3 ? <Link href="/dashboard/rappels?filtre=a-relancer" className={headerLink}>Voir les {due.length}</Link> : null}
          >
            {due.slice(0, 3).map((reminder) => (
              <li key={reminder.id}>
                <Link href="/dashboard/rappels?filtre=a-relancer" className={rowClassName}>
                  <span aria-hidden="true" className="h-8 w-2 shrink-0 rounded-full bg-animeo-border" />
                  <RowText name={nameOf(reminder)} detail={`${reminder.clientName}${now ? `, ${relativeDayLabel(reminder.dueDate).toLocaleLowerCase("fr-FR")}` : ""}`} />
                </Link>
              </li>
            ))}
          </Block>
        ) : null}
      </div>

      {pending.length > 0 ? (
        <Block
          title="Demandes à traiter"
          className="max-md:order-2"
          action={pending.length > 2 ? (
            <button type="button" onClick={() => openManager(undefined, { pendingOnly: true })} className={`${headerLink} ${pending.length === 3 ? "md:hidden" : ""}`}>Voir les {pending.length}</button>
          ) : null}
        >
          {pending.slice(0, 3).map((request, index) => {
            const choices = hasSlotOptions(request);
            const day = request.date === today ? "Aujourd’hui" : capitalizeFirst(requestDayFormat.format(new Date(`${request.date}T12:00:00`)));
            return (
              <li key={request.id} data-testid="handheld-request" className={`py-3 ${index === 2 ? "max-md:hidden" : index === 1 ? "max-md:border-b-0" : ""}`}>
                <p className="text-base font-medium text-animeo-dark [overflow-wrap:anywhere]">{nameOf(request)} <RequestExpiryBadge appointment={request} /></p>
                <p className="text-sm text-animeo-muted [overflow-wrap:anywhere]">
                  {choices ? `${request.slotOptions?.length} horaires proposés` : `${day}${now && request.date === today ? "" : " à"} ${request.start}`}, {request.mode === "home" ? cityOf(request) : "cabinet"}, {request.clientName}
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {choices
                    ? <button type="button" onClick={() => openManager(request.id)} className={softAction}>{appointmentLabels.chooseTime}</button>
                    : <button type="button" onClick={() => void acceptRequest(request)} aria-label={`Accepter la demande ${deNom(request.animalName)}`} className={softAction}><Check aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />{appointmentLabels.acceptShort}</button>}
                  <Button type="button" variant="secondary" onClick={() => openManager(request.id)} aria-label={`Voir la demande ${deNom(request.animalName)}`} className="min-h-12">Voir</Button>
                </div>
              </li>
            );
          })}
        </Block>
      ) : null}

      {openedAppointment ? (
        <AgendaEventPopover key={openedAppointment.id} appointment={openedAppointment} anchorRect={new DOMRect()} onSave={saveAppointment} onClose={() => setOpened(null)} />
      ) : null}
    </div>
  );
}

const requestDayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric" });

const cardClassName = "rounded-xl bg-animeo-surface p-4";
const actionClassName = "flex min-h-12 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-1 text-[15px] font-semibold transition active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark";
const primaryAction = `${actionClassName} bg-animeo text-white`;
const softAction = `${actionClassName} bg-[var(--theme-sidebar-active-bg)] text-[var(--theme-sidebar-active-text)]`;
const headerLink = "-my-2 -mr-2 flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-[var(--theme-sidebar-active-text)]";
const rowClassName = "flex min-h-[60px] w-full items-center gap-3 text-left active:bg-animeo-bg";

function Block({ title, action, className = "", children }: { title: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`${cardClassName} pb-1.5 ${className}`}>
      <div className="flex min-h-7 items-center justify-between gap-3 pb-3">
        <h2 className="text-base font-semibold text-animeo-dark">{title}</h2>
        {action}
      </div>
      <ul className="divide-y divide-animeo-border-soft border-t border-animeo-border-soft">{children}</ul>
    </section>
  );
}

function RowText({ name, detail }: { name: string; detail: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-base font-medium text-animeo-dark">{name}</span>
      <span className="block truncate text-sm text-animeo-muted">{detail}</span>
    </span>
  );
}
