"use client";

import { useServiceLook } from "@/components/agenda/use-service-look";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Building2, ChevronRight, House, MapPin, MapPinned, X } from "lucide-react";
import { appointmentLabels } from "@/components/appointments/appointment-labels";
import { durationLabel } from "@/components/appointments/manager-view";
import { hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { Button } from "@/components/ui/button";
import type { Appointment } from "@/data/appointments";
import { lastSessionDateAction } from "@/lib/appointments-actions";
import { minutesToTime, timeToMinutes } from "@/lib/booking-validation";
import { capitalizeFirst } from "@/lib/format";

/**
 * Pièces communes aux deux fiches d'un rendez-vous sur ordinateur : celle de
 * l'agenda (AppointmentSummary) et celle de la gestion des rendez-vous
 * (AppointmentDetailsPanel). Maquette validée le 2026-12-23 : chaque genre de
 * geste a sa forme, pour ne plus se perdre entre des boutons identiques.
 */

const RealMap = dynamic(() => import("@/components/tours/real-map").then((mod) => mod.RealMap), { ssr: false, loading: () => null });

const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const dayYearFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const sessionFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

const focusClassName = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark";

/** L'année seulement quand ce n'est pas celle en cours. */
function longDate(dateId: string): string {
  const date = new Date(`${dateId}T12:00:00`);
  return capitalizeFirst((date.getFullYear() === new Date().getFullYear() ? dayFormat : dayYearFormat).format(date));
}

/** Le jour et l'heure en grand, dans la couleur du rendez-vous sur l'agenda. */
export function AppointmentTimeBlock({ appointment }: { appointment: Appointment }) {
  const cabinet = appointment.mode === "cabinet";
  const sector = !cabinet && Boolean(appointment.interventionId || appointment.inSector);
  const cancelled = appointment.status === "cancelled";
  const look = appointment.status === "pending"
    ? "bg-animeo-warning-soft text-animeo-warning outline-[1.5px] -outline-offset-[1.5px] outline-dashed outline-animeo-accent"
    : cancelled ? "bg-animeo-border-soft text-animeo-dark"
    : cabinet ? "bg-place-cabinet-solid text-white" : sector ? "bg-place-sector-solid text-white" : "bg-place-home-solid text-white";
  const PlaceIcon = cabinet ? Building2 : sector ? MapPin : House;
  const choices = hasSlotOptions(appointment);
  const serviceLook = useServiceLook();
  return (
    <div style={appointment.status === "pending" || cancelled ? undefined : serviceLook(appointment.serviceName)} className={`rounded-[10px] px-4 py-3.5 ${look}`}>
      {choices ? (
        <p className="text-xl font-bold">{appointment.slotOptions?.length} horaires proposés</p>
      ) : (
        <>
          <p className="text-sm font-semibold">{longDate(appointment.date)}</p>
          <p className={`mt-0.5 text-[26px] font-bold leading-tight tabular-nums ${cancelled ? "line-through" : ""}`}>
            {appointment.start} – {minutesToTime(timeToMinutes(appointment.start) + appointment.duration)}
          </p>
        </>
      )}
      <p className="mt-1 flex items-center gap-1.5 text-[13px] font-medium">
        <PlaceIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
        {cabinet ? "Au cabinet" : sector ? "À domicile, en secteur" : "À domicile"} · {durationLabel(appointment.duration)}
      </p>
    </div>
  );
}

/** Les raccourcis, à parts égales sur une ligne. */
export function ActionTiles({ children }: { children: ReactNode }) {
  return <div className="grid auto-cols-fr grid-flow-col gap-2 empty:hidden">{children}</div>;
}

export function ActionTile({ icon, label, ariaLabel, href, external = false, onClick }: { icon: ReactNode; label: string; ariaLabel?: string; href?: string; external?: boolean; onClick?: () => void }) {
  const className = `flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-[10px] bg-[var(--theme-sidebar-active-bg)] px-1 text-center text-[13px] font-semibold leading-tight text-[var(--theme-sidebar-active-text)] transition hover:brightness-95 active:scale-[0.98] [&_svg]:h-5 [&_svg]:w-5 ${focusClassName}`;
  if (!href) return <button type="button" onClick={onClick} aria-label={ariaLabel} className={className}>{icon}{label}</button>;
  if (href.startsWith("/")) return <Link href={href} aria-label={ariaLabel} className={className}>{icon}{label}</Link>;
  return <a href={href} aria-label={ariaLabel} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={className}>{icon}{label}</a>;
}

/**
 * L'adresse d'un rendez-vous à domicile, sur un petit plan quand sa position
 * est connue. Au cabinet : seulement le lien vers la carte des clients.
 * `onOpenMap` : la fenêtre se ferme avant de partir. `compact` : plan plus bas,
 * pour que l'adresse reste en vue dans la fenêtre de gestion.
 */
export function AppointmentPlace({ appointment, mapHref, onOpenMap, compact = false }: { appointment: Appointment; mapHref: string | null; onOpenMap?: () => void; compact?: boolean }) {
  const link = mapHref ? (
    <Link
      href={mapHref}
      onClick={onOpenMap ? (event) => { event.preventDefault(); onOpenMap(); } : undefined}
      className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md text-sm font-semibold text-animeo underline-offset-4 hover:underline ${focusClassName}`}
    >
      <MapPinned aria-hidden="true" className="h-[18px] w-[18px]" />
      {appointmentLabels.showOnMap}
    </Link>
  ) : null;
  if (appointment.mode === "cabinet" || !appointment.location.trim()) return link;

  const point = appointment.latitude != null && appointment.longitude != null
    ? { lat: appointment.latitude, lng: appointment.longitude }
    : appointment.clientPoint ?? null;
  return (
    <section aria-label="Lieu du rendez-vous" className="overflow-hidden rounded-[10px] bg-animeo-bg">
      {point ? (
        // Une image, pas une carte à manipuler : l'adresse et les liens suivent.
        <div inert className={`pointer-events-none [&_.leaflet-control-zoom]:hidden ${compact ? "h-[104px]" : "h-[120px] [@media(min-height:840px)]:h-[160px]"}`}>
          <RealMap
            key={`${point.lat}:${point.lng}`}
            points={[]}
            defaultCenter={[point.lat, point.lng]}
            pin={{ ...point, label: appointment.location }}
            initialZoom={14}
            wheelZoom="afterClick"
            keyboard={false}
            frameClassName=""
            heightClassName="h-full"
          />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-3 px-3.5 py-1">
        <p className="min-w-[9rem] flex-1 py-1.5 text-sm leading-snug text-animeo-dark [overflow-wrap:anywhere]">{appointment.location}</p>
        {link}
      </div>
    </section>
  );
}

/** Une information : ce que c'est à gauche, sa valeur à droite. */
export function InfoRow({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2.5 text-sm">
      <span aria-hidden="true" className="mt-px shrink-0 text-animeo-muted [&_svg]:h-[18px] [&_svg]:w-[18px]">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-[13px] text-animeo-muted">{label}</dt>
        <dd className="mt-0.5 whitespace-pre-line font-semibold text-animeo-dark [overflow-wrap:anywhere]">{children}</dd>
      </div>
    </div>
  );
}

/** Une ligne qui mène à une fiche : le nom, ce qu'on ouvre, la flèche. */
export function LinkRow({ icon, name, label, href, onOpen }: { icon: ReactNode; name: string; label: string; href: string; onOpen: () => void }) {
  return (
    <Link href={href} onClick={(event) => { event.preventDefault(); onOpen(); }} className={`-mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2 text-sm text-animeo-dark transition hover:bg-animeo-soft ${focusClassName}`}>
      <span aria-hidden="true" className="shrink-0 text-animeo-muted [&_svg]:h-[18px] [&_svg]:w-[18px]">{icon}</span>
      <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>{" "}
      <span className="shrink-0 text-[13px] text-animeo-muted">{label}</span>
      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted" />
    </Link>
  );
}

/** Annuler, refuser : toujours le même bouton rouge, seul sur sa ligne (demande de Loïc, 2026-12-23). */
export function CancelButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="danger" onClick={onClick} icon={<X aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.5} />} className="w-full whitespace-nowrap font-bold ring-[1.5px] ring-inset ring-animeo-danger/60">
      {label}
    </Button>
  );
}

/** Dernière séance terminée de l'animal avant ce rendez-vous ; null : aucune, ou pas de réponse (hors ligne). */
export function useLastSession(appointment: Pick<Appointment, "animalId" | "date">): string | null {
  const { animalId, date } = appointment;
  const [lastSession, setLastSession] = useState<string | null>(null);
  useEffect(() => {
    if (!animalId) return;
    let live = true;
    lastSessionDateAction(animalId, date).then((found) => { if (live) setLastSession(found); }, () => {});
    return () => { live = false; };
  }, [animalId, date]);
  return lastSession ? sessionFormat.format(new Date(`${lastSession}T12:00:00`)) : null;
}
