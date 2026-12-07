"use client";

import Image from "next/image";
import { useEffect, useRef, type FormEvent } from "react";
import { BookingActions, StepHeading } from "@/components/booking/booking-ui";
import { ownServicePhoto } from "@/data/service-photos";
import type { BookingMode, PublicProfessional, PublicService } from "@/data/public-booking";
import { hasCabinet, visitsHomes, type PracticeMode } from "@/lib/practice-mode";
import { formatDuration } from "@/lib/agenda-selection";

type ConsultationStepProps = {
  professional: PublicProfessional;
  serviceId: string | null;
  mode: BookingMode | null;
  onServiceChange: (serviceId: string) => void;
  onModeChange: (mode: BookingMode) => void;
  /** Code postal déjà saisi, le cas échéant (retour en arrière, reprise). */
  postalCode: string;
  onPostalCodeChange: (postalCode: string) => void;
  /** Secteur reconnu à partir du code postal, et ses jours de passage. */
  tourZone: { name: string; tourDays: string[] } | null;
  onNext: () => void;
};

function availabilityLabel(service: PublicService, mode: PracticeMode) {
  const cabinet = service.cabinetEnabled && hasCabinet(mode);
  const home = service.homeEnabled && visitsHomes(mode);
  if (cabinet && home) return "Cabinet ou domicile";
  if (home) return "À domicile uniquement";
  return "Au cabinet uniquement";
}

export function ConsultationStep({ professional, serviceId, mode, onServiceChange, onModeChange, postalCode, onPostalCodeChange, tourZone, onNext }: ConsultationStepProps) {
  const service = professional.services.find((item) => item.id === serviceId);
  /**
   * Le code postal n'est demandé que s'il sert à quelque chose : sans aucune
   * tournée, il n'y aurait rien à marquer dans le calendrier, et ce serait un
   * champ de plus pour rien avant de choisir sa date.
   */
  const hasTours = professional.zones.some((zone) => zone.tourDays.length > 0);
  const locationRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const skipNextScroll = useRef(true);
  const skipNextActionsScroll = useRef(true);

  useEffect(() => {
    if (skipNextScroll.current) {
      // Ne pas défiler au premier rendu : seulement quand l'utilisateur
      // vient de choisir une prestation, pas lorsqu'il revient sur cette
      // étape avec un choix déjà fait.
      skipNextScroll.current = false;
      return;
    }
    if (serviceId) locationRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [serviceId]);

  // Une fois prestation + mode choisis, l'étape est complète : amène le
  // bouton "Continuer" à l'écran plutôt que de laisser l'utilisateur le
  // chercher en bas de page (mêmes règles que le défilement vers "Où ?"
  // ci-dessus — jamais au premier rendu/restauration d'une session).
  useEffect(() => {
    if (skipNextActionsScroll.current) {
      skipNextActionsScroll.current = false;
      return;
    }
    if (serviceId && mode) actionsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [serviceId, mode]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (serviceId && mode) onNext();
  }

  function selectService(nextServiceId: string) {
    onServiceChange(nextServiceId);
  }

  // Ce qui est proposé : d'abord ce que le professionnel pratique, ensuite
  // ce qui est ouvert en ce moment.
  const offersCabinet = hasCabinet(professional.practiceMode);
  const offersHome = visitsHomes(professional.practiceMode);
  const cabinetOpen = service ? offersCabinet && professional.cabinetAvailable && service.cabinetEnabled : false;
  const homeOpen = service ? offersHome && professional.homeAvailable && service.homeEnabled : false;
  const singleMode = offersCabinet !== offersHome;

  // Un seul mode d'exercice : il n'y a rien à choisir. Le mode est posé
  // d'office, et la question « Où ? » disparaît plutôt que d'afficher une
  // seule carte déjà cochée.
  // De même quand la prestation n'est ouverte qu'à un seul lieu (audit du
  // 2026-12-07, A5 : l'ostéopathie équine, à domicile seulement, laissait
  // « Continuer » sans effet tant qu'on n'avait pas cliqué la seule carte).
  const onlyOpen: BookingMode | null = !service ? null : singleMode ? (offersCabinet ? "CABINET" : "HOME") : cabinetOpen !== homeOpen ? (cabinetOpen ? "CABINET" : "HOME") : null;
  useEffect(() => {
    if (onlyOpen && mode !== onlyOpen) onModeChange(onlyOpen);
  }, [onlyOpen, mode, onModeChange]);

  // Rappel du choix dans la barre collée en bas, sur téléphone : on voit
  // ce qu'on s'apprête à réserver sans remonter la liste.
  const summary = service ? (
    <span className="block">
      <span className="block truncate text-sm font-semibold text-animeo-dark">{service.name}</span>
      <span className="block truncate text-xs text-animeo-muted">
        {[mode === "CABINET" ? "Cabinet" : mode === "HOME" ? "À domicile" : null, formatDuration(service.duration), mode ? priceFor(service, mode) : null].filter(Boolean).join(" · ")}
      </span>
    </span>
  ) : null;

  return (
    <form onSubmit={submit}>
      <StepHeading eyebrow="Étape 1 · Consultation" title="Quelle consultation souhaitez-vous ?" />
      {/* Une ligne par prestation, prix compris : on compare d'un coup d'œil,
          sans ouvrir chaque carte (refonte de décembre 2026 — les grandes
          cartes à photo ronde ne laissaient voir que deux prestations à la
          fois sur téléphone, et le prix n'apparaissait qu'après le choix). */}
      <div className="space-y-2">
        {professional.services.map((item, index) => {
          const selected = serviceId === item.id;
          const only = availabilityLabel(item, professional.practiceMode);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectService(item.id)}
              aria-pressed={selected}
              className={`flex w-full items-center gap-3 rounded-lg border p-2.5 pr-4 text-left outline-none transition touch-manipulation focus-visible:ring-2 focus-visible:ring-animeo-dark focus-visible:ring-offset-2 sm:gap-4 ${
                selected ? "border-animeo bg-animeo-soft ring-1 ring-animeo" : "border-animeo-border bg-white hover:border-animeo-border-strong"
              }`}
            >
              {/* Seulement la photo du praticien : la même photo de chien sur
                  trois prestations faisait gabarit (audit du 2026-12-07). */}
              {ownServicePhoto(item.photoUrl) ? (
                <Image
                  src={ownServicePhoto(item.photoUrl)!}
                  alt=""
                  unoptimized
                  priority={index < 3}
                  width={56}
                  height={56}
                  className="h-14 w-14 shrink-0 rounded-md bg-animeo-soft object-cover"
                />
              ) : null}
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold leading-tight text-animeo-dark">{item.name}</span>
                <span className="mt-0.5 block text-sm text-animeo-muted">
                  {[item.animalTypes.join(", "), formatDuration(item.duration), only === "Cabinet ou domicile" ? null : only].filter(Boolean).join(" · ")}
                </span>
                {/* La description ne s'ouvre que pour la prestation choisie :
                    dix descriptions ouvertes noieraient la liste. */}
                {selected && item.description.trim() ? <span className="mt-1.5 block text-sm leading-5 text-animeo-dark">{item.description}</span> : null}
              </span>
              <span className="shrink-0 self-start pt-1 text-right text-base font-semibold tabular-nums text-animeo-dark">{fromPrice(item, professional.practiceMode)}</span>
            </button>
          );
        })}
      </div>

      {service ? (
        <div ref={locationRef} className="mt-5 animate-gentle-reveal scroll-mt-6">
          {singleMode ? null : <p className="mb-2 text-sm font-semibold text-animeo-dark">Où ?</p>}
          <div className={singleMode ? "hidden" : "grid grid-cols-2 gap-2"}>
            {offersCabinet ? (
            <ModeCard
              title="Au cabinet"
              ariaLabel="Consultation au cabinet"
              // L'adresse complète est dans « Adresse du cabinet », à côté :
              // ici, la ville suffit à se situer.
              detail={professional.cabinetCity}
              price={`${service.cabinetPrice} €`}
              selected={mode === "CABINET"}
              disabled={!cabinetOpen}
              disabledLabel={!service.cabinetEnabled ? `Non proposée au cabinet` : "Cabinet fermé pour le moment"}
              onClick={() => onModeChange("CABINET")}
            />
            ) : null}
            {offersHome ? (
            <ModeCard
              title="À domicile"
              ariaLabel="Consultation à domicile"
              detail="Chez vous"
              price={priceFor(service, "HOME")}
              selected={mode === "HOME"}
              disabled={!homeOpen}
              disabledLabel={!service.homeEnabled ? "Proposée uniquement au cabinet" : "Domicile fermé pour le moment"}
              onClick={() => onModeChange("HOME")}
            />
            ) : null}
          </div>
          {mode === "HOME" && service.travelFeeMode === "fixed" && service.fixedTravelFee > 0 ? (
            <p className="mt-2 text-xs leading-5 text-animeo-muted">Déplacement compris ({service.fixedTravelFee} €).</p>
          ) : null}
          {mode === "HOME" && service.travelFeeMode === "zone" ? (
            <p className="mt-2 text-xs leading-5 text-animeo-muted">Des frais de déplacement s’ajoutent selon votre secteur ; le total s’affiche une fois l’adresse saisie.</p>
          ) : null}

          {mode === "HOME" && hasTours ? (
            <div className="mt-4 rounded-lg border border-animeo-border bg-animeo-bg p-4">
              <label htmlFor="booking-postal-code" className="block text-sm font-semibold text-animeo-dark">
                Votre code postal
              </label>
              <p className="mt-0.5 text-xs text-animeo-muted">
                Pour vous montrer, à l’étape suivante, les jours où nous passons déjà près de chez vous.
              </p>
              <input
                id="booking-postal-code"
                value={postalCode}
                onChange={(event) => onPostalCodeChange(event.target.value.replace(/\D/g, "").slice(0, 5))}
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="76000"
                aria-describedby="booking-postal-code-feedback"
                className="mt-2.5 h-12 w-full max-w-[9rem] rounded-md border border-animeo-border-strong bg-white px-3.5 text-base font-semibold tabular-nums text-animeo-dark outline-none transition focus:border-animeo focus-visible:ring-2 focus-visible:ring-animeo-dark focus-visible:ring-offset-2"
              />

              {/* Secteur non desservi : on ne dit rien plutôt que d'annoncer
                  une absence. Le parcours continue exactement comme avant. */}
              <p id="booking-postal-code-feedback" role="status" aria-live="polite" className="mt-2 text-xs font-bold text-animeo-positive">
                {tourZone
                  ? `✓ ${tourZone.name} — passage régulier le${tourZone.tourDays.length > 1 ? "s" : ""} ${tourZone.tourDays.join(" et ").toLocaleLowerCase("fr-FR")}.`
                  : ""}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      <BookingActions ref={actionsRef} nextDisabled={!serviceId || !mode} summary={summary} />
    </form>
  );
}

/**
 * Prix d'une prestation dans un mode donné. À domicile, des frais fixes sont
 * compris (audit du 2026-12-07, A3) ; seuls des frais selon le secteur,
 * encore inconnus ici, font écrire « dès ».
 */
function priceFor(service: PublicService, mode: BookingMode): string {
  if (mode === "CABINET") return `${service.cabinetPrice} €`;
  if (service.travelFeeMode === "fixed") return `${service.homePrice + service.fixedTravelFee} €`;
  return service.travelFeeMode === "zone" ? `dès ${service.homePrice} €` : `${service.homePrice} €`;
}

function homeTotal(service: PublicService): number {
  return service.homePrice + (service.travelFeeMode === "fixed" ? service.fixedTravelFee : 0);
}

/**
 * Prix affiché dans la liste, avant le choix du lieu : le seul prix quand il
 * n'y en a qu'un, sinon « dès » le moins cher. Seuls les modes réellement
 * proposés comptent.
 */
function fromPrice(service: PublicService, practiceMode: PracticeMode): string {
  const prices: number[] = [];
  const cabinet = service.cabinetEnabled && hasCabinet(practiceMode);
  const home = service.homeEnabled && visitsHomes(practiceMode);
  if (cabinet) prices.push(service.cabinetPrice);
  if (home) prices.push(homeTotal(service));
  if (prices.length === 0) return "";
  const lowest = Math.min(...prices);
  const varies = new Set(prices).size > 1 || (home && service.travelFeeMode === "zone");
  return `${varies ? "dès " : ""}${lowest} €`;
}

function ModeCard({ title, ariaLabel, detail, price, selected, disabled, disabledLabel, onClick }: { title: string; ariaLabel: string; detail: React.ReactNode; price: string; selected: boolean; disabled: boolean; disabledLabel: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={selected} aria-label={ariaLabel} className={`flex min-h-[4.5rem] flex-col justify-center rounded-lg border p-3 text-left outline-none transition touch-manipulation focus-visible:ring-2 focus-visible:ring-animeo-dark focus-visible:ring-offset-2 sm:p-4 ${selected ? "border-animeo bg-animeo-soft ring-1 ring-animeo" : "border-animeo-border bg-white hover:border-animeo-border-strong"} disabled:cursor-not-allowed disabled:bg-animeo-surface-alt disabled:opacity-65`}>
      <span className="block text-base font-semibold text-animeo-dark">{title}</span>
      <span className="mt-0.5 block text-sm text-animeo-muted">{disabled ? disabledLabel : <>{detail}{detail ? " · " : ""}<span className="font-semibold text-animeo-dark">{price}</span></>}</span>
    </button>
  );
}
