"use client";

import { useEffect, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { useDashboardTheme } from "@/components/theme/dashboard-theme-provider";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { dayCopyOf } from "@/lib/offline/day-copy";
import { clearDayCopy, dayCopyState, disableDayCopy, saveDayCopy, serverDayCopyState, subscribeDayCopy, turnDayCopyOff, turnDayCopyOn } from "@/lib/offline/day-copy-store";

const THEME_VARIABLES = ["background", "surface", "border", "heading", "text", "muted", "action", "sidebar-active-bg", "sidebar-active-text"];

function themeColors(): Record<string, string> {
  const shell = document.querySelector("[data-app-shell]");
  if (!shell) return {};
  const computed = getComputedStyle(shell);
  return Object.fromEntries(THEME_VARIABLES.map((name) => [name, computed.getPropertyValue(`--theme-${name}`).trim()]));
}

const useDayCopy = () => useSyncExternalStore(subscribeDayCopy, dayCopyState, serverDayCopyState);

/**
 * Tient la copie à jour, depuis les rendez-vous déjà chargés et relus chaque
 * minute. `loadedAt` : l'heure du serveur qui les a lus, jamais celle de
 * l'écriture, pour que « Copie de 8 h 12 » dise vrai.
 */
export function DayCopyKeeper({ loadedAt, enabled }: { loadedAt: string; enabled: boolean }) {
  const { appointments } = useAppointments();
  const user = useCurrentUser();
  const { owner } = useDayCopy();
  const { theme, effectiveMode } = useDashboardTheme();
  const userId = user?.id;
  const assisted = Boolean(user?.assistance);

  useEffect(() => {
    if (!enabled) disableDayCopy();
    if (!owner || !userId) return;
    // Assistance : jamais de copie, et celle de l'appareil s'efface.
    if (assisted) void clearDayCopy();
    else if (!enabled || owner !== userId) void turnDayCopyOff();
    else void saveDayCopy({ ...dayCopyOf(appointments, userId, loadedAt), theme: themeColors() });
  }, [appointments, assisted, enabled, effectiveMode, loadedAt, owner, theme, userId]);

  return null;
}

/** À la connexion : session terminée, révoquée ou fermée, la copie n'a plus lieu d'être. */
export function DayCopyEraser() {
  useEffect(() => { void clearDayCopy(); }, []);
  return null;
}

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "numeric", minute: "2-digit" });
const clock = (iso: string) => timeFormat.format(new Date(iso)).replace(":", " h ");

/** Mon compte : l'option, propre à cet appareil. Au doigt seulement, sauf si elle est déjà active. */
export function DayCopyCard() {
  const user = useCurrentUser();
  const { owner, copiedAt, failed, disabled } = useDayCopy();
  if (!user || user.assistance || disabled) return null;
  const active = owner === user.id;

  return (
    <Card className={`p-5 sm:p-6 ${active ? "" : "hidden handheld:block"}`}>
      <div className="flex items-center justify-between gap-4">
        <h2 id="day-copy-title" className="flex items-center gap-2 font-extrabold text-animeo-dark"><WifiOff aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo" />Garder ma journée sur cet appareil</h2>
        <Switch labelledBy="day-copy-title" checked={active} onChange={(next) => { if (next) turnDayCopyOn(user.id); else void turnDayCopyOff(); }} />
      </div>
      <p className="mt-1 text-sm text-animeo-muted">Sans réseau, vos rendez-vous d’aujourd’hui et de demain restent lisibles : heure, client, téléphone, adresse, animal et prestation. Rien ne s’y modifie.</p>
      <p className="mt-2 text-sm text-animeo-muted">Qui déverrouille cet appareil peut lire cette copie : protégez-le par un code, et n’activez pas l’option sur un appareil partagé. Elle s’efface à la déconnexion.</p>
      {active && failed ? <p role="alert" className="mt-3 rounded-md bg-animeo-danger-soft px-4 py-3 text-sm font-bold text-animeo-danger">La copie n’a pas pu se faire. En navigation privée, le navigateur ne le permet pas.</p> : null}
      {active && !failed && copiedAt ? (
        <p role="status" className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-t border-animeo-border-soft pt-2 text-sm text-animeo-dark">
          Dernière copie à {clock(copiedAt)}.
          {/* Hors du logiciel : une vraie navigation, pas un Link. */}
          <a href="/ma-journee.html" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Voir ma journée</a>
        </p>
      ) : null}
    </Card>
  );
}
