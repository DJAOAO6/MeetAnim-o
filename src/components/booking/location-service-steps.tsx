"use client";

import Image from "next/image";
import { Building2, House } from "lucide-react";
import { useEffect, useRef, type FormEvent } from "react";
import { SPECIES_INK, SpeciesGlyph } from "@/components/ui/species-avatar";
import { speciesArtFor } from "@/data/species";
import { StepHeading } from "@/components/booking/booking-ui";
import { Button } from "@/components/ui/button";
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

export function ConsultationStep({ professional, serviceId, mode, onServiceChange, onModeChange, postalCode, onPostalCodeChange, tourZone, onNext }: ConsultationStepProps) {
  const service = professional.services.find((item) => item.id === serviceId);
  /**
   * Le code postal n'est demandé que s'il sert à quelque chose : sans aucune
   * tournée, il n'y aurait rien à marquer dans le calendrier, et ce serait un
   * champ de plus pour rien avant de choisir sa date.
   */
  const hasTours = professional.zones.some((zone) => zone.tourDays.length > 0);
  const selectedCardRef = useRef<HTMLDivElement>(null);
  const skipNextScroll = useRef(true);

  /**
   * Défilement automatique (revu au lot 4, à la demande de Loïc) : jamais de
   * saut vers un endroit périmé. On attend que la mise en page soit stable —
   * la carte précédente se referme, la nouvelle s'ouvre — puis on ne bouge
   * que du strict nécessaire (`nearest`) pour montrer la carte choisie en
   * entier, lieux compris. Les marges de défilement de la carte tiennent
   * compte de la barre « Continuer » collée en bas sur téléphone.
   */
  useEffect(() => {
    if (skipNextScroll.current) {
      // Ne pas défiler au premier rendu : seulement quand l'utilisateur
      // vient de choisir une prestation, pas lorsqu'il revient sur cette
      // étape avec un choix déjà fait.
      skipNextScroll.current = false;
      return;
    }
    if (!serviceId) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => selectedCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [serviceId]);

  // Choisir un lieu ne fait jamais défiler la page (retour de Loïc, lot 4) :
  // « Continuer » est dans la carte, juste sous le choix.
  function pickMode(next: BookingMode) {
    onModeChange(next);
  }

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
  // Lot 4 (demande de Loïc) : aucune carte n'est cochée d'avance. Seul le
  // professionnel qui n'exerce qu'en un lieu voit le lieu posé d'office, car
  // la question « Où ? » ne lui est alors pas posée du tout.
  const onlyOpen: BookingMode | null = service && singleMode ? (offersCabinet ? "CABINET" : "HOME") : null;
  useEffect(() => {
    if (onlyOpen && mode !== onlyOpen) onModeChange(onlyOpen);
  }, [onlyOpen, mode, onModeChange]);

  return (
    <form onSubmit={submit}>
      <StepHeading eyebrow="Étape 1 · Consultation" title="Quelle consultation souhaitez-vous ?" />
      {/* Une ligne par prestation, prix compris : on compare d'un coup d'œil,
          sans ouvrir chaque carte (refonte de décembre 2026 — les grandes
          cartes à photo ronde ne laissaient voir que deux prestations à la
          fois sur téléphone, et le prix n'apparaissait qu'après le choix). */}
      {/* Une carte par prestation : case ronde, image, détail avec les lieux
          en icônes, prix. Le choix du lieu s'ouvre DANS la prestation choisie
          (lot 4, A26), avec le prix propre à chaque lieu. */}
      <div className="space-y-2">
        {professional.services.map((item, index) => {
          const selected = serviceId === item.id;
          const places = servicePlaces(item, professional.practiceMode);
          const photo = ownServicePhoto(item.photoUrl);
          return (
            <div key={item.id} ref={selected ? selectedCardRef : undefined} className={`scroll-mt-4 scroll-mb-4 rounded-lg border transition ${selected ? "border-animeo bg-animeo-soft ring-1 ring-animeo" : "border-animeo-border bg-white hover:border-animeo-border-strong"}`}>
            <button
              type="button"
              onClick={() => selectService(item.id)}
              aria-pressed={selected}
              className="flex w-full items-center gap-2.5 rounded-lg p-2.5 pr-3 text-left @min-[40rem]/page:gap-3 @min-[40rem]/page:pr-4 outline-none touch-manipulation focus-visible:ring-2 focus-visible:ring-animeo-dark focus-visible:ring-offset-2 @min-[40rem]/page:gap-4"
            >
              <span aria-hidden="true" className={`h-[18px] w-[18px] shrink-0 rounded-full border-2 transition-[border-width,border-color] ${selected ? "border-[6px] border-animeo" : "border-animeo-border-strong bg-white"}`} />
              {/* La photo du praticien si elle existe, sinon la silhouette de
                  l'espèce : chaque prestation garde une image, sans répéter
                  la même photo générique (audit du 2026-12-07). */}
              {photo ? (
                <Image
                  src={photo}
                  alt=""
                  unoptimized
                  priority={index < 3}
                  width={56}
                  height={56}
                  className="h-10 w-10 shrink-0 rounded-md bg-animeo-soft object-cover @max-[23rem]:hidden @min-[40rem]/page:h-14 @min-[40rem]/page:w-14"
                />
              ) : (
                <span aria-hidden="true" data-testid="service-species-art" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md @max-[23rem]:hidden @min-[40rem]/page:h-14 @min-[40rem]/page:w-14" style={{ backgroundColor: speciesArtFor(item.animalTypes[0])?.tint ?? "var(--theme-surface-alt)" }}>
                  <SpeciesGlyph species={item.animalTypes[0]} className="h-[70%] w-[70%]" color={SPECIES_INK} />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold leading-tight text-animeo-dark">{item.name}</span>
                {/* Écran très étroit (320 px) : le prix passe sous le nom et l'image
                    s'efface, sinon le nom chevauchait le prix. */}
                <span className="mt-0.5 hidden text-base font-semibold tabular-nums text-animeo-dark @max-[23rem]:block">{fromPrice(item, professional.practiceMode)}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-animeo-muted">
                  <span>{[item.animalTypes.join(", "), formatDuration(item.duration)].filter(Boolean).join(" · ")}</span>
                  {places.length ? <PlaceIcons places={places} /> : null}
                </span>
                {/* La description ne s'ouvre que pour la prestation choisie :
                    dix descriptions ouvertes noieraient la liste. */}
                {selected && item.description.trim() ? <span className="mt-1.5 block text-sm leading-5 text-animeo-dark">{item.description}</span> : null}
              </span>
              <span className="shrink-0 self-start pt-1 text-right text-base font-semibold tabular-nums text-animeo-dark @max-[23rem]:hidden">{fromPrice(item, professional.practiceMode)}</span>
            </button>
            {selected && service ? (
        <div className="animate-gentle-reveal px-2.5 pb-3 @min-[40rem]/page:pl-[3.4rem] @min-[40rem]/page:pr-4">
          {singleMode ? null : <p className="mb-2 text-sm font-semibold text-animeo-dark">Où ?</p>}
          <div className={singleMode ? "hidden" : "grid gap-2 @min-[40rem]/page:grid-cols-2"}>
            {offersCabinet ? (
            <ModeCard
              place="CABINET"
              title="Au cabinet"
              ariaLabel="Consultation au cabinet"
              // L'adresse complète est dans « Adresse du cabinet », à côté :
              // ici, la ville suffit à se situer.
              detail={professional.cabinetCity}
              price={`${service.cabinetPrice} €`}
              selected={mode === "CABINET"}
              disabled={!cabinetOpen}
              disabledLabel={!service.cabinetEnabled ? `Non proposée au cabinet` : "Cabinet fermé pour le moment"}
              onClick={() => pickMode("CABINET")}
            />
            ) : null}
            {offersHome ? (
            <ModeCard
              place="HOME"
              title="À domicile"
              ariaLabel="Consultation à domicile"
              detail={service.travelFeeMode === "zone" ? "+ déplacement selon votre secteur" : service.travelFeeMode === "fixed" && service.fixedTravelFee > 0 ? `Chez vous, trajet compris (${service.fixedTravelFee} €)` : "Chez vous"}
              price={priceFor(service, "HOME")}
              selected={mode === "HOME"}
              disabled={!homeOpen}
              disabledLabel={!service.homeEnabled ? "Proposée uniquement au cabinet" : "Domicile fermé pour le moment"}
              onClick={() => pickMode("HOME")}
            />
            ) : null}
          </div>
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

          {/* « Continuer » dans la carte choisie (retour de Loïc, lot 4) :
              il s'active dès que le lieu est choisi, juste après le code
              postal le cas échéant. */}
          <div className="mt-3 flex items-center justify-end gap-3 border-t border-animeo/20 pt-3">
            {mode ? <span className="min-w-0 flex-1 truncate text-sm text-animeo-muted">{mode === "CABINET" ? "Au cabinet" : "À domicile"} · {priceFor(service, mode)}</span> : <span className="min-w-0 flex-1 text-sm text-animeo-muted">Choisissez où.</span>}
            <Button type="submit" disabled={!mode} className="touch-manipulation">Continuer</Button>
          </div>
        </div>
            ) : null}
            </div>
          );
        })}
      </div>
    </form>
  );
}

/**
 * Prix d'une prestation dans un mode donné, sans mot devant (retour de Loïc,
 * lot 4). À domicile, des frais fixes sont compris (audit du 2026-12-07,
 * A3) ; des frais selon le secteur sont dits à côté, dans la carte du lieu.
 */
function priceFor(service: PublicService, mode: BookingMode): string {
  if (mode === "CABINET") return `${service.cabinetPrice} €`;
  return `${homeTotal(service)} €`;
}

function homeTotal(service: PublicService): number {
  return service.homePrice + (service.travelFeeMode === "fixed" ? service.fixedTravelFee : 0);
}

/**
 * Prix affiché dans la liste, avant le choix du lieu : le prix seul quand il
 * n'y en a qu'un, sinon la fourchette « 60 – 80 € ». Seuls les modes
 * réellement proposés comptent.
 */
function fromPrice(service: PublicService, practiceMode: PracticeMode): string {
  const prices: number[] = [];
  if (service.cabinetEnabled && hasCabinet(practiceMode)) prices.push(service.cabinetPrice);
  if (service.homeEnabled && visitsHomes(practiceMode)) prices.push(homeTotal(service));
  if (prices.length === 0) return "";
  const lowest = Math.min(...prices);
  const highest = Math.max(...prices);
  return lowest === highest ? `${lowest} €` : `${lowest} – ${highest} €`;
}

type Place = "CABINET" | "HOME";

/** Les lieux où la prestation se pratique, parmi ceux du professionnel. */
function servicePlaces(service: PublicService, mode: PracticeMode): Place[] {
  const places: Place[] = [];
  if (service.cabinetEnabled && hasCabinet(mode)) places.push("CABINET");
  if (service.homeEnabled && visitsHomes(mode)) places.push("HOME");
  return places;
}

const PLACE_ICON = { CABINET: Building2, HOME: House } as const;
const PLACE_WORD = { CABINET: "cabinet", HOME: "domicile" } as const;
const PLACE_ONLY = { CABINET: "au cabinet uniquement", HOME: "à domicile uniquement" } as const;

/** « · [bâtiment] cabinet · [maison] domicile » : icône et mot, jamais l'icône seule. */
function PlaceIcons({ places }: { places: Place[] }) {
  // Un seul bloc insécable : sur téléphone, il passe entier à la ligne.
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden="true" className="@max-[40rem]/page:hidden">·</span>
      {places.map((place) => {
        const Icon = PLACE_ICON[place];
        return (
          <span key={place} className="inline-flex items-center gap-1">
            <Icon aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
            {places.length === 1 ? PLACE_ONLY[place] : PLACE_WORD[place]}
          </span>
        );
      })}
    </span>
  );
}

function ModeCard({ place, title, ariaLabel, detail, price, selected, disabled, disabledLabel, onClick }: { place: Place; title: string; ariaLabel: string; detail: React.ReactNode; price: string; selected: boolean; disabled: boolean; disabledLabel: string; onClick: () => void }) {
  const Icon = PLACE_ICON[place];
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={selected} aria-label={ariaLabel} className={`flex min-h-[3.5rem] items-start gap-3 rounded-lg border bg-white p-3 text-left outline-none transition touch-manipulation focus-visible:ring-2 focus-visible:ring-animeo-dark focus-visible:ring-offset-2 ${selected ? "border-animeo ring-1 ring-animeo" : "border-animeo-border hover:border-animeo-border-strong"} disabled:cursor-not-allowed disabled:bg-animeo-surface-alt disabled:opacity-65`}>
      <span aria-hidden="true" className={`mt-0.5 h-[18px] w-[18px] shrink-0 rounded-full border-2 ${selected ? "border-[6px] border-animeo" : "border-animeo-border-strong"}`} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-base font-semibold text-animeo-dark"><Icon aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />{title}</span>
          {disabled ? null : <span className="text-base font-semibold tabular-nums text-animeo-dark">{price}</span>}
        </span>
        <span className="mt-0.5 block text-sm text-animeo-muted">{disabled ? disabledLabel : detail}</span>
      </span>
    </button>
  );
}
