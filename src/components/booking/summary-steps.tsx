"use client";
import { stripLocality } from "@/data/geocoding";

import { choiceRankLabel, type SlotChoice } from "@/lib/slot-requests";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { BookingActions, StepHeading } from "@/components/booking/booking-ui";
import type { AnimalInformation, BookingAddress, BookingMode, OwnerInformation, PublicBookingRequest, PublicProfessional, PublicService } from "@/data/public-booking";
import { buildIcsContent, formatBookingDateLabels, formatBookingReference } from "@/lib/booking-validation";
import { buildGoogleCalendarLink, buildOutlookCalendarLink } from "@/lib/calendar/client-calendar-links";
import { Button } from "@/components/ui/button";
import { CalendarDays, CalendarPlus, Check, Info, MapPin, PawPrint, Phone, Stethoscope, User } from "lucide-react";
import { formatDuration } from "@/lib/agenda-selection";

type BookingSummaryProps = {
  professional: PublicProfessional;
  mode: BookingMode;
  service: PublicService;
  address: BookingAddress;
  dateId: string;
  time: string;
  /** Plusieurs horaires proposés (C8), par ordre de préférence. */
  choices?: SlotChoice[];
  owner: OwnerInformation;
  animal: AnimalInformation;
  consultationPrice: number;
  travelFee: number;
  submitting?: boolean;
  submitError?: string | null;
  onBack: () => void;
  onSubmit: () => void;
  /** Rouvre une étape (1 consultation, 2 date et heure, 3 vous et votre animal) pour corriger. */
  onEdit?: (step: number) => void;
};

function addMinutes(time: string, minutes: number) {
  const [hours, currentMinutes] = time.split(":").map(Number);
  const total = hours * 60 + currentMinutes + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function BookingSummary({ professional, mode, service, address, dateId, time, choices, owner, animal, consultationPrice, travelFee, submitting = false, submitError, onBack, onSubmit, onEdit }: BookingSummaryProps) {
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [consentMissing, setConsentMissing] = useState(false);
  const consentRef = useRef<HTMLInputElement>(null);
  const date = formatBookingDateLabels(dateId);

  // Le bouton reste actif (audit du 2026-12-07, A1) : pâle, il ne disait pas
  // pourquoi, et sur téléphone la case passait sous la barre du bas. Un appui
  // sans la case cochée amène la case à l'écran et dit quoi faire.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (!privacyAccepted) {
      setConsentMissing(true);
      consentRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      consentRef.current?.focus({ preventScroll: true });
      return;
    }
    onSubmit();
  }

  const multiple = choices && choices.length > 1 ? choices : null;
  const total = consultationPrice + travelFee;
  const place = mode === "HOME"
    ? [stripLocality(address.address, address.postalCode, address.city), address.addressExtra, [address.postalCode, address.city].filter(Boolean).join(" ")].filter(Boolean)
    : [professional.cabinetAddress, [professional.cabinetPostalCode, professional.cabinetCity].filter(Boolean).join(" ")].filter(Boolean);

  return (
    <form onSubmit={submit}>
      <StepHeading eyebrow="Étape 4 · Vérifier et envoyer" title="Vérifiez votre demande" description={`Ce n’est pas encore un rendez-vous : ${professional.firstName} le confirme après l’envoi.`} />

      {/* Une seule liste, lue de haut en bas : quand, où, qui, combien. */}
      <dl className="divide-y divide-animeo-border rounded-lg border border-animeo-border bg-white text-sm">
        <SummaryRow icon={<Stethoscope aria-hidden="true" className="h-4 w-4" />} label="Consultation" onEdit={onEdit ? () => onEdit(1) : undefined}>
          {service.name}
          <span className="block text-animeo-muted">{formatDuration(service.duration)}</span>
        </SummaryRow>
        <SummaryRow icon={<CalendarDays aria-hidden="true" className="h-4 w-4" />} label={multiple ? "Vos horaires" : "Date et heure"} onEdit={onEdit ? () => onEdit(2) : undefined}>
          {multiple ? (
            <ol className="space-y-0.5">
              {multiple.map((choice, index) => (
                <li key={`${choice.date}-${choice.time}`}><span className="text-animeo-muted">{choiceRankLabel(index + 1)} · </span>{formatBookingDateLabels(choice.date).fullLabel}, {choice.time} – {addMinutes(choice.time, service.duration)}</li>
              ))}
            </ol>
          ) : (
            <>{date.fullLabel}<span className="block text-animeo-muted">{time} – {addMinutes(time, service.duration)}</span></>
          )}
        </SummaryRow>
        <SummaryRow icon={<MapPin aria-hidden="true" className="h-4 w-4" />} label={mode === "CABINET" ? "Au cabinet" : "À domicile"} onEdit={onEdit ? () => onEdit(mode === "CABINET" ? 1 : 3) : undefined}>
          {place.map((line) => <span key={line} className="block">{line}</span>)}
        </SummaryRow>
        <SummaryRow icon={<User aria-hidden="true" className="h-4 w-4" />} label="Vos coordonnées" onEdit={onEdit ? () => onEdit(3) : undefined}>
          {owner.firstName} {owner.lastName}
          <span className="block text-animeo-muted">{owner.phone}</span>
          <span className="block break-all text-animeo-muted">{owner.email}</span>
        </SummaryRow>
        <SummaryRow icon={<PawPrint aria-hidden="true" className="h-4 w-4" />} label="Votre animal" onEdit={onEdit ? () => onEdit(3) : undefined}>
          {[animal.name, animal.species, animal.breed].filter(Boolean).join(" · ")}
        </SummaryRow>
        <div className="px-4 py-3.5 sm:px-5">
          <dt className="sr-only">Tarif</dt>
          <dd className="space-y-1.5">
            <PriceLine label="Consultation" value={consultationPrice} />
            {travelFee > 0 ? <PriceLine label="Déplacement" value={travelFee} /> : null}
            <span className="flex items-baseline justify-between gap-3 border-t border-animeo-border pt-2.5">
              <span className="font-semibold text-animeo-dark">Total</span>
              <span className="text-lg font-semibold tabular-nums text-animeo-dark">{total} €</span>
            </span>
          </dd>
        </div>
      </dl>

      <label className={`mt-5 flex scroll-mb-32 cursor-pointer items-start gap-3 rounded-lg border p-3.5 ${consentMissing && !privacyAccepted ? "border-animeo-danger-border bg-animeo-danger-soft" : "border-animeo-border"}`}>
        <input
          ref={consentRef}
          type="checkbox"
          checked={privacyAccepted}
          onChange={(event) => { setPrivacyAccepted(event.target.checked); if (event.target.checked) setConsentMissing(false); }}
          aria-invalid={consentMissing && !privacyAccepted ? true : undefined}
          aria-describedby={consentMissing && !privacyAccepted ? "booking-consent-error" : undefined}
          className="mt-0.5 h-5 w-5 shrink-0 accent-animeo-brand"
        />
        <span className="text-sm leading-6 text-animeo-dark">
          J’accepte l’utilisation de mes informations pour traiter cette demande.{" "}
          <a
            href={`/politique-de-confidentialite/${professional.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-animeo underline underline-offset-2 hover:text-animeo-dark"
          >
            Politique de confidentialité
          </a>
        </span>
      </label>
      {consentMissing && !privacyAccepted ? (
        <p id="booking-consent-error" role="alert" className="mt-2 text-sm font-semibold text-animeo-danger">Cochez la case ci-dessus pour envoyer votre demande.</p>
      ) : null}
      <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-animeo-muted">
        <Info aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" />
        {multiple
          ? `${professional.firstName} retiendra l’un de ces ${multiple.length} horaires ; ils restent réservés pour vous jusque-là.`
          : `Cette demande sera envoyée en attente de validation par ${professional.firstName}. Vous recevrez un e-mail dès sa réponse.`}
      </p>
      <p className="mt-1 flex items-start gap-2 text-sm leading-6 text-animeo-muted">
        <span aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" />
        <span>
          Pour annuler ou déplacer ensuite, répondez à l’e-mail de {professional.firstName}
          {professional.showPhonePublicly && professional.phone.trim() ? <> ou appelez au <a href={`tel:${professional.phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-animeo underline underline-offset-2">{professional.phone}</a></> : null}.
        </span>
      </p>
      {submitError ? <p role="alert" aria-live="polite" className="mt-3 rounded-lg border border-animeo-danger-border bg-animeo-danger-soft px-3.5 py-3 text-sm font-semibold text-animeo-danger">{submitError} Revenez à l’étape précédente pour choisir un autre horaire.</p> : null}
      <BookingActions
        onBack={onBack}
        nextLabel={submitting ? "Envoi en cours…" : "Envoyer ma demande"}
        loading={submitting}
        pulseKey={privacyAccepted ? "case-cochee" : null}
      />
    </form>
  );
}

function SummaryRow({ icon, label, children, onEdit }: { icon: ReactNode; label: string; children: ReactNode; onEdit?: () => void }) {
  return (
    <div className="flex gap-3 px-4 py-3.5 sm:px-5">
      <span className="mt-0.5 shrink-0 text-animeo-muted">{icon}</span>
      <div className="min-w-0 flex-1 sm:flex sm:gap-4">
        <dt className="text-animeo-muted sm:w-36 sm:shrink-0">{label}</dt>
        <dd className="mt-0.5 text-animeo-dark sm:mt-0">{children}</dd>
      </div>
      {/* Lot 4 (A28) : chaque partie se corrige sur place, sans tout refaire. */}
      {onEdit ? (
        <button type="button" onClick={onEdit} aria-label={`Modifier : ${label}`} className="-my-2 min-h-11 shrink-0 self-start rounded-md px-1.5 text-sm font-semibold text-animeo underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-animeo-dark">
          Modifier
        </button>
      ) : null}
    </div>
  );
}

function PriceLine({ label, value }: { label: string; value: number }) {
  return <span className="flex justify-between gap-3"><span className="text-animeo-muted">{label}</span><span className="tabular-nums text-animeo-dark">{value} €</span></span>;
}

export function BookingSuccess({ professional, request, service, onReset }: { professional: PublicProfessional; request: PublicBookingRequest; service: PublicService; onReset: () => void }) {
  const date = formatBookingDateLabels(request.date);
  const lieu = request.mode === "CABINET" ? [professional.cabinetAddress, professional.cabinetCity].filter(Boolean).join(", ") :[request.address?.city, request.address?.postalCode].filter(Boolean).join(" · ");
  const reference = formatBookingReference(request.id);

  // L'événement dit qu'il est provisoire (lot 4, A28) : tant que le
  // professionnel n'a pas confirmé, ce n'est qu'une demande.
  const calendarSummary = `Demande en attente – ${professional.firstName} ${professional.lastName} (${service.name})`;
  const calendarDescription = `Demande de rendez-vous pour ${request.animal.name}, pas encore confirmée par ${professional.firstName} ${professional.lastName}${professional.company ? ` (${professional.company})` : ""}. Référence ${reference}. Vous recevrez un e-mail de confirmation ou une autre proposition d’horaire.`;
  const calendarLocation = request.mode === "CABINET" ? lieu : (lieu || "À domicile");
  const calendarLinkInput = { title: calendarSummary, description: calendarDescription, location: calendarLocation, dateId: request.date, start: request.time, durationMinutes: service.duration };

  // Fichier .ics généré côté client (aucune requête serveur nécessaire) et
  // proposé en data: URI plutôt qu'en Blob + URL.createObjectURL : un lien
  // <a download> statique suffit ici et évite de gérer la révocation de
  // l'URL objet. Compatible Apple Calendar (iPhone/iPad/macOS) — voir
  // buildIcsContent (booking-validation.ts).
  const icsHref = `data:text/calendar;charset=utf-8,${encodeURIComponent(
    buildIcsContent({
      uid: `${request.id}@animeo.app`,
      dateId: request.date,
      start: request.time,
      durationMinutes: service.duration,
      summary: calendarSummary,
      description: calendarDescription,
      location: calendarLocation,
    }),
  )}`;

  // Google et Outlook : une URL pré-remplie que le client valide lui-même,
  // jamais d'autorisation OAuth demandée à ce stade (étape 14 du chantier
  // calendrier) — voir client-calendar-links.ts.
  const googleCalendarHref = buildGoogleCalendarLink(calendarLinkInput);
  const outlookCalendarHref = buildOutlookCalendarLink(calendarLinkInput);
  // Plusieurs horaires (C8) : rien à ajouter à l'agenda tant qu'aucun n'est retenu.
  const proposed = request.slots && request.slots.length > 1 ? request.slots : null;

  const calendarLinkClassName = "flex min-h-11 touch-manipulation items-center justify-center gap-2 rounded-lg border border-animeo-border bg-white px-4 text-sm font-semibold text-animeo-dark outline-none transition hover:border-animeo focus-visible:ring-2 focus-visible:ring-animeo-dark focus-visible:ring-offset-2";

  return (
    <div role="status" aria-live="polite" className="py-2 sm:py-4">
      <div className="flex items-start gap-3.5">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-animeo-positive-soft text-animeo-positive">
          <Check className="h-5 w-5" strokeWidth={2.5} />
        </span>
        <div className="min-w-0">
          <h2 id="booking-step-heading" tabIndex={-1} className="rounded-md text-xl font-semibold leading-tight text-animeo-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-animeo focus-visible:ring-offset-2">Demande envoyée à {professional.firstName}</h2>
          <p className="mt-1 text-sm text-animeo-muted">
            <span className="font-semibold text-animeo-warning">En attente de validation</span> · Référence {reference}
          </p>
        </div>
      </div>

      <p className="mt-4 text-base leading-6 text-animeo-dark">
        {professional.firstName} vous répond par e-mail pour {proposed ? "retenir l’un de vos horaires" : "confirmer ou vous proposer un autre horaire"}. Un récapitulatif part vers <span className="font-semibold">{request.owner.email}</span>.
      </p>

      <dl className="mt-5 divide-y divide-animeo-border rounded-lg border border-animeo-border bg-white px-4 text-sm sm:px-5">
        <SuccessLine label="Consultation">{service.name} · {request.animal.name}</SuccessLine>
        {proposed ? (
          <SuccessLine label="Horaires proposés">
            <span className="block">Votre demande porte sur {proposed.length} horaires.</span>
            <ol className="mt-1 space-y-0.5">
              {proposed.map((choice, index) => (
                <li key={`${choice.date}-${choice.time}`}><span className="text-animeo-muted">{choiceRankLabel(index + 1)} · </span>{formatBookingDateLabels(choice.date).fullLabel} à {choice.time}</li>
              ))}
            </ol>
          </SuccessLine>
        ) : (
          <SuccessLine label="Demandé pour">{date.fullLabel} à {request.time}</SuccessLine>
        )}
        <SuccessLine label="Lieu">{request.mode === "CABINET" ? "Au cabinet" : "À domicile"}{lieu ? ` · ${lieu}` : ""}</SuccessLine>
        <SuccessLine label="Montant"><span className="font-semibold tabular-nums">{request.totalPrice} €</span>{request.travelFee > 0 ? <span className="text-animeo-muted"> dont {request.travelFee} € de déplacement</span> : null}</SuccessLine>
        <SuccessLine label="Référence"><span className="tabular-nums">{reference}</span></SuccessLine>
      </dl>

      {professional.showPhonePublicly && professional.phone.trim() ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-sm text-animeo-muted">Une question, un changement ?</span>
          <a href={`tel:${professional.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-lg border border-animeo-border bg-white px-4 text-sm font-semibold text-animeo-dark outline-none transition hover:border-animeo focus-visible:ring-2 focus-visible:ring-animeo-dark focus-visible:ring-offset-2">
            <Phone aria-hidden="true" className="h-4 w-4" />Appeler {professional.firstName}
          </a>
        </div>
      ) : (
        <p className="mt-4 text-sm text-animeo-muted">Une question, un changement ? Répondez à l’e-mail de {professional.firstName}.</p>
      )}

      {/* Seulement après l'envoi, et marqué provisoire (lot 4, A28). Plusieurs
          horaires (C8) : rien à noter tant qu'aucun n'est retenu. */}
      {proposed ? null : <div className="mt-6 border-t border-animeo-border pt-5">
        <p className="text-sm font-semibold text-animeo-dark">Noter la date en attendant</p>
        <p className="mb-2 mt-0.5 text-xs text-animeo-muted">L’événement s’appelle « Demande en attente » jusqu’à la réponse de {professional.firstName}.</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <a href={googleCalendarHref} target="_blank" rel="noopener noreferrer" className={calendarLinkClassName}>
            <GoogleGIcon />
            Google Agenda
          </a>
          <a href={icsHref} download={`demande-${reference}.ics`} className={calendarLinkClassName}>
            <CalendarPlus aria-hidden="true" className="h-4 w-4 shrink-0" />
            Apple Calendar
          </a>
          <a href={outlookCalendarHref} target="_blank" rel="noopener noreferrer" className={calendarLinkClassName}>
            <CalendarPlus aria-hidden="true" className="h-4 w-4 shrink-0" />
            Outlook
          </a>
        </div>
      </div>}

      <Button type="button" variant="secondary" onClick={onReset} className="mt-6 w-full touch-manipulation sm:w-auto">Faire une autre demande</Button>
    </div>
  );
}

function SuccessLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4">
      <dt className="text-animeo-muted sm:w-36 sm:shrink-0">{label}</dt>
      <dd className="text-animeo-dark">{children}</dd>
    </div>
  );
}

function GoogleGIcon() {
  return <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-animeo-dark text-[10px] font-semibold text-white">G</span>;
}
