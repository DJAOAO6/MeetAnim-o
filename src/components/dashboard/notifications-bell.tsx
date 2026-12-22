"use client";

import { useBackToClose } from "@/lib/overlay-history";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { RequestExpiryBadge, hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { dateId, referenceDate, relativeDayLabel } from "@/components/dashboard/dashboard-date";
import { useReminders } from "@/components/dashboard/reminders-context";
import { Bell, CalendarClock, CalendarDays, Clock, Send } from "lucide-react";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import { useHandheld } from "@/components/ui/use-handheld";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import type { Appointment } from "@/data/appointments";
import { appointmentLabels } from "@/components/appointments/appointment-labels";
import { capitalizeFirst, deNom, formatNotificationBadge } from "@/lib/format";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { CloseButton } from "@/components/ui/close-button";
import { useConfirmCancellation } from "@/components/appointments/use-confirm-cancellation";

type NotificationsBellProps = {
  /** "surface" : bouton blanc sur fond clair (barre du haut). "plain" : sans cadre, dans la barre d'une page au doigt. "onDark" : bouton translucide sur le bandeau mobile de la sidebar. */
  variant?: "surface" | "onDark" | "plain";
};

const HIDDEN_STORAGE_KEY = "animeo:notifications:hidden";
const READ_STORAGE_KEY = "animeo:notifications:read";

/**
 * Il n'existe pas de table Notification en base : ce panneau dérive tout en
 * direct des vraies demandes de rendez-vous en attente et des vrais rappels
 * à relancer. « Lu » et « masqué » n'ont donc pas de pendant serveur — ce
 * sont des préférences d'affichage purement locales (par appareil), qui ne
 * touchent jamais le rendez-vous ou le rappel sous-jacent : le masquer ici
 * ne le résout pas, il reste à traiter normalement depuis Agenda/Rappels.
 */
function readStoredIds(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? new Set(parsed.filter((item): item is string => typeof item === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function persistStoredIds(key: string, ids: Set<string>) {
  try {
    window.localStorage.setItem(key, JSON.stringify([...ids]));
  } catch {
    // best-effort : une préférence d'affichage locale, jamais bloquant
  }
}

const requestDayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });

const notificationFooterButton = "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-sm font-medium text-animeo-dark transition hover:bg-animeo-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark";

export function NotificationsBell({ variant = "surface" }: NotificationsBellProps) {
  const { reminders } = useReminders();
  const { appointments, openManager, updateAppointmentStatus, acceptRequest } = useAppointments();
  const confirmCancellation = useConfirmCancellation();
  const pathname = usePathname();
  const todayId = dateId(referenceDate());
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Démarre vide (identique au rendu serveur) puis se remplit depuis
  // localStorage une fois l'hydratation passée (useHasMounted), pour ne
  // jamais désaccorder le premier rendu client du rendu serveur — ajusté
  // pendant le rendu plutôt que dans un effet, même motif que plus haut
  // dans ce fichier (pas de setState direct dans un effet).
  const hasMounted = useHasMounted();
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [storageLoaded, setStorageLoaded] = useState(false);
  if (hasMounted && !storageLoaded) {
    setStorageLoaded(true);
    setHiddenIds(readStoredIds(HIDDEN_STORAGE_KEY));
    setReadIds(readStoredIds(READ_STORAGE_KEY));
  }

  function markRead(key: string) {
    setReadIds((current) => {
      if (current.has(key)) return current;
      const next = new Set(current);
      next.add(key);
      persistStoredIds(READ_STORAGE_KEY, next);
      return next;
    });
  }

  function hideNotification(key: string) {
    setHiddenIds((current) => {
      const next = new Set(current);
      next.add(key);
      persistStoredIds(HIDDEN_STORAGE_KEY, next);
      return next;
    });
  }

  // Valider/Refuser directement depuis la notification, sans repasser par
  // l'agenda — la demande sort naturellement de pendingAppointments une fois
  // son statut changé (le filtre status === "pending" ne la retient plus).
  async function respondToRequest(appointment: Appointment, status: "confirmed" | "cancelled") {
    if (status === "confirmed") {
      if (await acceptRequest(appointment)) markRead(`pending:${appointment.id}`);
      return;
    }
    if (!(await confirmCancellation(appointment))) return;
    markRead(`pending:${appointment.id}`);
    const result = await updateAppointmentStatus(appointment.id, status);
    if (!result.ok) {
      notify.error(result.error ?? "Une erreur est survenue.");
      return;
    }
    notify.success(`Demande ${deNom(appointment.animalName)} refusée.`);
  }

  const dueReminders = useMemo(
    () => reminders
      .filter((reminder) => reminder.status === "À relancer" && !hiddenIds.has(`reminder:${reminder.id}`))
      .sort((first, second) => first.dueDate.localeCompare(second.dueDate)),
    [reminders, hiddenIds],
  );
  // Au doigt, le « + » et l'accueil annoncent déjà les demandes : une seule
  // annonce, la cloche garde les relances (chantier téléphone, lot 2).
  const handheld = useHandheld();
  const pendingAppointments = useMemo(
    () => handheld ? [] :
      appointments
        .filter((appointment) => appointment.status === "pending" && !hiddenIds.has(`pending:${appointment.id}`))
        .sort((first, second) => `${first.date} ${first.start}`.localeCompare(`${second.date} ${second.start}`)),
    [appointments, hiddenIds, handheld],
  );
  // Aucun troncage ici : la liste rendue ci-dessous est exhaustive (panneau
  // défilant), donc ce total correspond toujours à ce qui est réellement
  // atteignable — plus de badge qui ment sur un .slice(0, 4) local.
  const unreadCount = dueReminders.filter((reminder) => !readIds.has(`reminder:${reminder.id}`)).length
    + pendingAppointments.filter((appointment) => !readIds.has(`pending:${appointment.id}`)).length;
  const notificationCount = dueReminders.length + pendingAppointments.length;
  // Le numéro de la cloche = ce que le menu contient (demande de Loïc,
  // décembre 2026). Les non lues gardent leur point dans la liste, et la
  // pastille reste en couleur tant qu'il en reste une.
  const badgeLabel = formatNotificationBadge(notificationCount);

  // Ferme le panneau à chaque changement de route, ajusté pendant le rendu
  // plutôt que dans un effet (pas de setState synchrone dans un effet).
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    if (open) setOpen(false);
  }
  useBackToClose(() => setOpen(false), open);

  useEffect(() => {
    if (!open) return;

    // Focus géré à l'ouverture : on l'amène dans le panneau plutôt que de le
    // laisser sur le déclencheur, pour que la navigation clavier (Tab)
    // atteigne directement son contenu.
    panelRef.current?.focus();

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function close() {
    setOpen(false);
  }

  const triggerClassName = variant === "plain"
    ? "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-animeo-dark transition active:bg-animeo-soft"
    : variant === "onDark"
    ? "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[var(--theme-sidebar-hover)] text-[var(--theme-sidebar-text-strong)] transition hover:opacity-80"
    : "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-animeo-border bg-white text-animeo-dark transition hover:border-animeo hover:text-animeo";

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label={`Notifications${notificationCount > 0 ? ` — ${notificationCount}${unreadCount > 0 ? `, dont ${unreadCount} non lue${unreadCount > 1 ? "s" : ""}` : ""}` : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={triggerClassName}
      >
        <Bell aria-hidden="true" className={variant === "plain" ? "h-6 w-6" : "h-5 w-5"} strokeWidth={1.75} />
        {notificationCount > 0 ? (
          <span className={`absolute handheld:hidden -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-xs font-semibold leading-none tabular-nums text-white ring-2 ring-animeo-surface ${unreadCount > 0 ? "bg-[#C1533C]" : "bg-animeo-muted"}`}>
            {badgeLabel}
          </span>
        ) : null}
        {/* Au doigt, un point et pas un nombre : seul le « + » compte, et il compte
            les demandes. Deux nombres différents se contredisaient (2026-12-22). */}
        {hasMounted && unreadCount > 0 ? <span aria-hidden="true" data-testid="bell-dot" className="absolute right-2 top-2 hidden h-2.5 w-2.5 rounded-full bg-[#C1533C] ring-2 ring-animeo-bg handheld:block" /> : null}
      </button>

      {/* Discrète, hors flux visuel : signale le changement de compteur aux technologies d'assistance sans dépendre du focus. */}
      <span role="status" aria-live="polite" className="sr-only">
        {notificationCount > 0
          ? `${notificationCount} notification${notificationCount > 1 ? "s" : ""}${unreadCount > 0 ? `, dont ${unreadCount} non lue${unreadCount > 1 ? "s" : ""}` : ""}`
          : "Aucune notification"}
      </span>

      <div
        ref={panelRef}
        tabIndex={-1}
        // Fenêtre seulement une fois ouverte : la règle qui efface les boutons
        // flottants sous un menu (globals.css) la reconnaît ainsi.
        role={open ? "dialog" : undefined}
        aria-labelledby={titleId}
        className={`absolute right-0 top-[calc(100%+10px)] z-[1200] w-[26rem] max-w-[calc(100vw-2rem)] origin-top-right rounded-xl border border-animeo-border bg-animeo-surface p-1.5 shadow-menu outline-none will-change-[opacity] transition-[opacity,visibility] duration-150 ease-out motion-reduce:transition-none ${
          open ? "visible opacity-100" : "invisible pointer-events-none opacity-0"
        }`}
      >
        <p id={titleId} className="flex items-center gap-2 border-b border-animeo-border-soft px-3 pb-2.5 pt-2 text-sm font-semibold text-animeo-dark">
          <Bell aria-hidden="true" className="h-4 w-4 text-animeo-muted" strokeWidth={1.75} />
          Notifications
          {notificationCount > 0 ? <span className="font-normal text-animeo-muted">· {notificationCount}</span> : null}
        </p>

        <div className="max-h-[70vh] overflow-y-auto handheld:max-h-[calc(100dvh-var(--bottom-nav-top)-13rem)]">
          {notificationCount === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-animeo-muted">Aucune notification pour le moment.</p>
          ) : (
            <>
              {pendingAppointments.length > 0 ? (
                <div className="mb-1">
                  <p className="flex items-center gap-1.5 px-3 pb-1 pt-3 text-xs font-medium text-animeo-muted">
                    <CalendarClock aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Demandes de rendez-vous · {pendingAppointments.length}
                  </p>
                  <ul className="space-y-2 px-1.5 pt-1">
                  {pendingAppointments.map((appointment) => {
                    const key = `pending:${appointment.id}`;
                    const unread = !readIds.has(key);
                    const day = requestDayFormatter.format(new Date(`${appointment.date.slice(0, 10)}T12:00:00`)).replace(".", "");
                    return (
                      // Une carte par demande (lot 2, demande de Loïc : « refais une
                      // passe ») : qui, quand — le jour, pas seulement l'heure —, puis
                      // trois actions de même largeur.
                      <li key={appointment.id} className="group rounded-lg border border-animeo-border-soft bg-animeo-surface p-3">
                        <div className="flex items-start gap-2.5">
                          <SpeciesAvatar species={appointment.animalSpecies} photo={appointment.animalPhoto} size={32} />
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 text-sm text-animeo-dark">
                              {unread ? <span aria-label="Non lue" className="h-1.5 w-1.5 shrink-0 rounded-full bg-animeo" /> : null}
                              <span className="truncate font-semibold">{appointment.animalName}</span>
                              {appointment.animalSpecies ? <span className="shrink-0 text-animeo-muted">({appointment.animalSpecies.toLocaleLowerCase("fr-FR")})</span> : null}
                            </p>
                            <p className="truncate text-xs text-animeo-muted">{appointment.clientName}</p>
                            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium tabular-nums text-animeo-dark">
                              <Clock aria-hidden="true" className="h-3.5 w-3.5 text-animeo-muted" strokeWidth={1.75} />
                              {/* Plusieurs horaires proposés : l'heure du premier seul tromperait. */}
                              {hasSlotOptions(appointment) ? `${appointment.slotOptions?.length} horaires proposés` : `${capitalizeFirst(day)} · ${appointment.start}`}
                              <RequestExpiryBadge appointment={appointment} />
                            </p>
                          </div>
                          <CloseButton label={`Masquer la notification ${deNom(appointment.animalName)}`} tooltip="Masquer" onClick={() => hideNotification(key)} className="-mr-1 -mt-1 h-8! w-8! text-animeo-muted" />
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {hasSlotOptions(appointment) ? (
                            // Plusieurs horaires proposés (C8) : le choix se fait dans la demande.
                            <Button type="button" onClick={() => { markRead(key); close(); openManager(appointment.id); }} className="col-span-2 px-2">{appointmentLabels.chooseTime}</Button>
                          ) : (
                            <Button type="button" onClick={() => respondToRequest(appointment, "confirmed")} className="col-span-2 px-2">{appointmentLabels.acceptRequest}</Button>
                          )}
                          <Button type="button" variant="danger" onClick={() => respondToRequest(appointment, "cancelled")} className="whitespace-nowrap px-2">{appointmentLabels.declineRequest}</Button>
                          <Button type="button" variant="secondary" onClick={() => { markRead(key); close(); openManager(appointment.id); }} className="px-2">Détails</Button>
                        </div>
                      </li>
                    );
                  })}
                  </ul>
                </div>
              ) : null}

              {dueReminders.length > 0 ? (
                <div>
                  <p className="flex items-center gap-1.5 px-3 pb-1 pt-3 text-xs font-medium text-animeo-muted">
                    <Send aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Relances à envoyer · {dueReminders.length}
                  </p>
                  {dueReminders.map((reminder) => {
                    const key = `reminder:${reminder.id}`;
                    const unread = !readIds.has(key);
                    return (
                      <div key={reminder.id} className="group flex items-center gap-1 rounded-lg transition hover:bg-animeo-bg">
                        <Link href="/dashboard/rappels?filtre=a-relancer" onClick={() => { markRead(key); close(); }} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
                          {unread ? <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-animeo" /> : <span className="w-1.5 shrink-0" />}
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-animeo-soft text-animeo">
                            <Send aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-animeo-dark">{reminder.animalName}</span>
                            {/* Le retard sous le nom : à droite, il coupait le nom du client. */}
                            <span className="block truncate text-xs text-animeo-muted">
                              {reminder.clientName}
                              <span className={reminder.dueDate < todayId ? "text-animeo-warning" : ""}> · {relativeDayLabel(reminder.dueDate).toLocaleLowerCase("fr-FR")}</span>
                            </span>
                          </span>
                        </Link>
                        <CloseButton label={`Masquer la notification ${deNom(reminder.animalName)}`} tooltip="Masquer" onClick={() => hideNotification(key)} className="mr-1.5 h-8! w-8! text-animeo-muted" />
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </>
          )}
        </div>

        {pendingAppointments.length > 0 || dueReminders.length > 0 ? (
          <div className="mt-1 flex items-center gap-2 border-t border-animeo-border-soft px-1.5 pb-0.5 pt-2">
            {pendingAppointments.length > 0 ? (
              <Link href="/dashboard/agenda" onClick={close} className={notificationFooterButton}>
                <CalendarDays aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                Voir l’agenda
              </Link>
            ) : null}
            {dueReminders.length > 0 ? (
              <Link href="/dashboard/rappels" onClick={close} className={notificationFooterButton}>
                <Send aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                Voir les relances
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
