"use client";

import Link from "next/link";
import { Clock, Phone } from "lucide-react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { dateId, referenceDate } from "@/components/dashboard/dashboard-date";
import { useReminders } from "@/components/dashboard/reminders-context";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { hasModule } from "@/lib/modules";
import { toTelHref } from "@/lib/phone";

const secondaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-sm font-medium text-animeo-dark transition hover:bg-animeo-soft";

/**
 * L'essentiel de la journée en haut de l'accueil, sur téléphone seulement
 * (lot 3, A12, maquette validée) : le prochain rendez-vous avec de quoi
 * appeler, puis ce qui attend une réponse. Sur ordinateur, les blocs de
 * l'accueil le montrent déjà sans défiler.
 */
export function DashboardPhoneGlance() {
  const { appointments } = useAppointments();
  const { reminders } = useReminders();
  const modules = useCurrentUser()?.modules ?? [];
  // L'heure courante n'est lue qu'après montage : le serveur n'a pas celle du navigateur.
  const mounted = useHasMounted();
  const today = dateId(referenceDate());

  const now = new Date();
  const nowTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const next = mounted
    ? appointments
      .filter((appointment) => appointment.status === "confirmed" && appointment.date.slice(0, 10) === today && appointment.start >= nowTime)
      .sort((first, second) => first.start.localeCompare(second.start))[0]
    : undefined;
  const pending = appointments.filter((appointment) => appointment.status === "pending").length;
  const overdue = reminders.filter((reminder) => reminder.status === "À relancer" && reminder.dueDate < today).length;
  const showReminders = hasModule(modules, "REMINDERS");

  const minutesUntil = next ? toMinutes(next.start) - (now.getHours() * 60 + now.getMinutes()) : 0;
  const telHref = next?.clientPhone ? toTelHref(next.clientPhone) : null;

  return (
    <div className="mt-3 space-y-3 md:hidden" data-testid="dashboard-phone-glance">
      {next ? (
        <section aria-label="Prochain rendez-vous" className="rounded-xl border border-animeo-border bg-animeo-surface p-4">
          <p className="flex items-center gap-1.5 text-xs text-animeo-muted">
            <Clock aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
            Prochain rendez-vous · {minutesUntil < 60 ? `dans ${minutesUntil} min` : `dans ${Math.floor(minutesUntil / 60)} h ${String(minutesUntil % 60).padStart(2, "0")}`}
          </p>
          <div className="mt-2 flex items-center gap-3">
            <span className="text-2xl font-semibold tabular-nums text-animeo-dark">{next.start}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-animeo-dark">
                {next.animalName}{next.animalSpecies ? ` (${next.animalSpecies.toLocaleLowerCase("fr-FR")})` : ""} · {next.clientName}
              </span>
              <span className="block truncate text-sm text-animeo-muted">
                {next.serviceName} · {next.mode === "home" ? next.location : "Cabinet"}
              </span>
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {telHref ? (
              <a href={telHref} className={secondaryButton}><Phone aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Appeler</a>
            ) : <span />}
            {next.clientId ? <Link href={`/dashboard/clients/${next.clientId}`} className={secondaryButton}>Voir la fiche</Link> : null}
          </div>
        </section>
      ) : null}

      {pending > 0 || (showReminders && overdue > 0) ? (
        <div className="grid grid-cols-2 gap-2">
          {pending > 0 ? (
            <Link href="/dashboard/agenda?demandes=1" className="rounded-xl border border-animeo-warning-border bg-animeo-warning-soft p-3 text-animeo-dark">
              <span className="block text-xl font-semibold tabular-nums">{pending}</span>
              <span className="block text-sm">{pending > 1 ? "demandes" : "demande"} à traiter</span>
            </Link>
          ) : null}
          {showReminders && overdue > 0 ? (
            <Link href="/dashboard/rappels?filtre=a-relancer" className="rounded-xl border border-animeo-border bg-animeo-surface p-3 text-animeo-dark">
              <span className="block text-xl font-semibold tabular-nums">{overdue}</span>
              <span className="block text-sm">{overdue > 1 ? "relances" : "relance"} en retard</span>
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}
