"use client";

import { CalendarDays, CircleAlert, CircleCheck, MapPin, Stethoscope, User, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import type { AppointmentDraft, VisitLine } from "@/components/appointments/use-appointment-draft";
import { appointmentPartId, missingAppointmentParts, type AppointmentPart } from "@/lib/appointment-draft-missing";
import { minutesToTime, timeToMinutes } from "@/lib/booking-validation";
import { capitalizeFirst, formatEuros } from "@/lib/format";
import { formatDuration } from "@/components/appointments/appointment-form-sections";

/** Où poser le curseur dans la partie du formulaire qui reste à remplir. */
const focusSelectors: Record<AppointmentPart, string> = {
  client: "input",
  animal: "[role='group'] input, [role='group'] button, input",
  service: "select, input",
  date: "[data-move-target] button",
  start: "input[type='time']",
  address: "[role='combobox'], input",
};

function goToPart(part: AppointmentPart) {
  const section = document.getElementById(appointmentPartId(part));
  if (!section) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  section.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  section.querySelector<HTMLElement>(focusSelectors[part])?.focus({ preventScroll: true });
}

/**
 * Le rendez-vous tel qu'il sera créé, à droite du formulaire (demande de
 * Loïc, 2026-12-21) : il se remplit à chaque choix, et ce qui manque est en
 * orange, avec un lien vers l'endroit où le saisir. Écran large seulement :
 * ailleurs, le résumé du bas de la fenêtre suffit.
 */
export function AppointmentLiveCard({ draft, visit, cabinetAddress }: { draft: AppointmentDraft; visit?: VisitLine[]; cabinetAddress: string }) {
  const missing = missingAppointmentParts(draft);
  const lacks = (part: AppointmentPart) => missing.includes(part);
  const duration = visit ? visit.reduce((total, line) => total + line.duration, 0) : draft.duration;
  const price = visit ? visit.reduce((total, line) => total + line.price, 0) : draft.price;
  const animals = visit ? visit.map((line) => line.animalName).join(", ") : draft.animalName.trim();
  const address = draft.place === "cabinet"
    ? cabinetAddress || "Adresse du cabinet non renseignée"
    : [draft.addressLine.trim(), [draft.postalCode.trim(), draft.city.trim()].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  return (
    <section aria-label="Fiche du rendez-vous" className="rounded-xl border border-animeo-border bg-animeo-surface p-4">
      <div className="flex items-center gap-3 border-b border-animeo-border-soft pb-3.5">
        {animals ? (
          <SpeciesAvatar species={draft.animalSpecies} size={46} />
        ) : (
          <span aria-hidden="true" className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full border border-dashed border-animeo-border-strong text-sm font-semibold text-animeo-muted">?</span>
        )}
        <span className="min-w-0">
          <span className="block break-words text-base font-semibold text-animeo-dark">{animals || "Animal à choisir"}</span>
          <span className="block break-words text-sm text-animeo-muted">{(visit ? `${visit.length} animaux` : draft.animalDetail) || (animals ? "" : "Rendez-vous en préparation")}</span>
        </span>
      </div>

      <ul className="py-1.5">
        {lacks("client") ? <MissingRow icon={User} part="client" label="Client à choisir" />
          : lacks("animal") ? <MissingRow icon={User} part="animal" label="Animal à choisir" detail={draft.clientName} />
          : <Row icon={User} title={draft.clientName} detail={draft.clientPhone} />}

        {visit ? visit.map((line, index) => <Row key={line.animalId ?? index} icon={Stethoscope} title={line.serviceName} detail={`${line.animalName} · ${formatDuration(line.duration)}`} />)
          : lacks("service") ? <MissingRow icon={Stethoscope} part="service" label="Prestation à choisir" />
          : <Row icon={Stethoscope} title={draft.serviceName} detail={formatDuration(draft.duration)} />}

        {lacks("date") ? <MissingRow icon={CalendarDays} part="date" label="Jour à choisir" />
          : lacks("start") ? <MissingRow icon={CalendarDays} part="start" label="Heure à choisir" detail={formatDay(draft.date)} />
          : <Row icon={CalendarDays} title={formatDay(draft.date)} detail={`${draft.start} à ${minutesToTime(timeToMinutes(draft.start) + duration)}`} />}

        {lacks("address") ? <MissingRow icon={MapPin} part="address" label="Adresse à saisir" detail="À domicile" />
          : <Row icon={MapPin} title={draft.place === "cabinet" ? "Au cabinet" : draft.place === "tour" ? "En tournée" : "À domicile"} detail={address} />}
      </ul>

      <p className="flex items-baseline justify-between gap-3 border-t border-animeo-border-soft pt-3 text-base font-semibold text-animeo-dark">
        <span>Total</span>
        <span className="tabular-nums">{formatEuros(price)}</span>
      </p>

      <p role="status" className={`mt-3 flex items-center gap-2 text-sm font-semibold ${missing.length > 0 ? "rounded-lg bg-animeo-warning-soft px-3 py-2.5 text-animeo-warning" : "py-2.5 text-animeo-positive"}`}>
        {missing.length > 0 ? <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" /> : <CircleCheck aria-hidden="true" className="h-4 w-4 shrink-0" />}
        {missing.length > 0 ? `Encore ${missing.length} information${missing.length > 1 ? "s" : ""}` : "Tout est prêt"}
      </p>
    </section>
  );
}

function Row({ icon: Icon, title, detail }: { icon: LucideIcon; title: ReactNode; detail?: string }) {
  return (
    <li className="flex min-h-11 items-start gap-2.5 py-1.5 text-sm">
      <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-animeo-muted" strokeWidth={1.75} />
      <span className="min-w-0">
        <span className="block break-words font-semibold text-animeo-dark">{title}</span>
        {detail ? <span className="block break-words text-animeo-muted">{detail}</span> : null}
      </span>
    </li>
  );
}

function MissingRow({ icon: Icon, part, label, detail }: { icon: LucideIcon; part: AppointmentPart; label: string; detail?: string }) {
  return (
    <li>
      <button type="button" onClick={() => goToPart(part)} className="flex min-h-11 w-full items-center gap-2.5 rounded-lg py-1.5 text-left text-sm">
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-warning" strokeWidth={1.75} />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-animeo-warning">{label}</span>
          {detail ? <span className="block break-words text-animeo-muted">{detail}</span> : null}
        </span>
        <span className="shrink-0 font-semibold text-animeo-warning underline underline-offset-4">Compléter</span>
      </button>
    </li>
  );
}

function formatDay(dateId: string): string {
  const [year, month, day] = dateId.split("-").map(Number);
  return capitalizeFirst(new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(year, month - 1, day, 12)));
}
