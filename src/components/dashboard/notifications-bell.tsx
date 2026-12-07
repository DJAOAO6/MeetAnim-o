"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { RequestExpiryBadge, hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { relativeDayLabel } from "@/components/dashboard/dashboard-date";
import { useReminders } from "@/components/dashboard/reminders-context";
import { Bell, CalendarClock, CalendarDays, PawPrint, Send } from "lucide-react";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import type { Appointment } from "@/data/appointments";
import { formatNotificationBadge } from "@/lib/format";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { CloseButton } from "@/components/ui/close-button";
import { useConfirmCancellation } from "@/components/appointments/use-confirm-cancellation";

type NotificationsBellProps = {
  /** "surface" : bouton blanc sur fond clair (HeaderActions). "onDark" : bouton translucide sur le bandeau mobile de la sidebar. */
  variant?: "surface" | "onDark";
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

const notificationFooterButton = "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-sm font-medium text-animeo-dark transition hover:bg-animeo-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark";

export function NotificationsBell({ variant = "surface" }: NotificationsBellProps) {
  const { reminders } = useReminders();
  const { appointments, openManager, updateAppointmentStatus, acceptRequest } = useAppointments();
  const confirmCancellation = useConfirmCancellation();
  const pathname = usePathname();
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
    notify.success(`Demande de ${appointment.animalName} refusée.`);
  }

  const dueReminders = useMemo(
    () => reminders
      .filter((reminder) => reminder.status === "À relancer" && !hiddenIds.has(`reminder:${reminder.id}`))
      .sort((first, second) => first.dueDate.localeCompare(second.dueDate)),
    [reminders, hiddenIds],
  );
  const pendingAppointments = useMemo(
    () =>
      appointments
        .filter((appointment) => appointment.status === "pending" && !hiddenIds.has(`pending:${appointment.id}`))
        .sort((first, second) => `${first.date} ${first.start}`.localeCompare(`${second.date} ${second.start}`)),
    [appointments, hiddenIds],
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

  const triggerClassName = variant === "onDark"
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
        <Bell aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
        {notificationCount > 0 ? (
          <span className={`absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-xs font-semibold leading-none tabular-nums text-white ring-2 ring-animeo-surface ${unreadCount > 0 ? "bg-[#C1533C]" : "bg-animeo-muted"}`}>
            {badgeLabel}
          </span>
        ) : null}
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
        aria-labelledby={titleId}
        className={`absolute right-0 top-[calc(100%+10px)] z-[1200] w-[24rem] max-w-[calc(100vw-2rem)] origin-top-right rounded-xl border border-animeo-border bg-animeo-surface p-1.5 shadow-menu outline-none transition duration-200 ease-out ${
          open ? "visible translate-y-0 scale-100 opacity-100" : "invisible pointer-events-none -translate-y-2 scale-95 opacity-0"
        }`}
      >
        <p id={titleId} className="flex items-center gap-2 border-b border-animeo-border-soft px-3 pb-2.5 pt-2 text-sm font-semibold text-animeo-dark">
          <Bell aria-hidden="true" className="h-4 w-4 text-animeo-muted" strokeWidth={1.75} />
          Notifications
          {notificationCount > 0 ? <span className="font-normal text-animeo-muted">· {notificationCount}</span> : null}
        </p>

        <div className="max-h-[70vh] overflow-y-auto">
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
                  {pendingAppointments.map((appointment) => {
                    const key = `pending:${appointment.id}`;
                    const unread = !readIds.has(key);
                    return (
                      <div key={appointment.id} className="group rounded-lg transition hover:bg-animeo-bg">
                        <div className="flex items-center gap-1">
                          <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
                            {unread ? <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-animeo" /> : <span className="w-1.5 shrink-0" />}
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-animeo-warning-soft text-animeo-warning">
                              <CalendarClock aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-animeo-dark">{appointment.animalName}</span>
                              <span className="block truncate text-xs text-animeo-muted">{appointment.clientName}</span>
                            </span>
                            {/* Plusieurs horaires proposés : l'heure du premier seul tromperait. */}
                            <span className="flex shrink-0 flex-col items-end gap-1 text-xs tabular-nums text-animeo-muted">
                              {hasSlotOptions(appointment) ? `${appointment.slotOptions?.length} horaires` : appointment.start}
                              <RequestExpiryBadge appointment={appointment} />
                            </span>
                          </div>
                          <CloseButton label={`Masquer la notification de ${appointment.animalName}`} tooltip="Masquer" onClick={() => hideNotification(key)} className="mr-2" />
                        </div>
                        <div className="flex flex-wrap items-center gap-2 px-3 pb-2.5">
                          {hasSlotOptions(appointment) ? (
                            // Plusieurs horaires proposés (C8) : le choix se fait dans la demande.
                            <Button type="button" onClick={() => { markRead(key); close(); openManager(appointment.id); }}>Choisir l’horaire</Button>
                          ) : (
                            <Button type="button" onClick={() => respondToRequest(appointment, "confirmed")}>Accepter</Button>
                          )}
                          <Button type="button" variant="danger" onClick={() => respondToRequest(appointment, "cancelled")}>Refuser</Button>
                          <Button type="button" variant="secondary" onClick={() => { markRead(key); close(); openManager(appointment.id); }} className="ml-auto">Voir plus</Button>
                        </div>
                      </div>
                    );
                  })}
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
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-animeo-soft text-animeo">
                            <PawPrint aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-animeo-dark">{reminder.animalName}</span>
                            <span className="block truncate text-xs text-animeo-muted">{reminder.clientName}</span>
                          </span>
                          <span className="shrink-0 text-xs text-animeo-muted">{relativeDayLabel(reminder.dueDate)}</span>
                        </Link>
                        <CloseButton label={`Masquer la notification de ${reminder.animalName}`} tooltip="Masquer" onClick={() => hideNotification(key)} className="mr-2" />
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
