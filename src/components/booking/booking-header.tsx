import Image from "next/image";
import { Info, Phone } from "lucide-react";
import { buttonBaseClassName, buttonSizeClassName, buttonVariantClassName } from "@/components/ui/button";
import type { PublicProfessional } from "@/data/public-booking";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";

function isImageValue(value: string): boolean {
  return value.startsWith("data:image") || value.startsWith("http://") || value.startsWith("https://");
}

/**
 * Où et comment le professionnel reçoit, en une ligne : « Rouen et Normandie ·
 * cabinet à Rouen et à domicile ». Rien n'est dit d'un mode qu'il ne
 * pratique pas, ni d'un mode fermé en ce moment.
 */
function placeLine(professional: PublicProfessional): string {
  const cabinet = hasCabinet(professional.practiceMode) && professional.cabinetAvailable;
  const home = visitsHomes(professional.practiceMode) && professional.homeAvailable;
  const city = professional.cabinetCity.trim();
  // Le secteur tel que le professionnel l'écrit, sans « Basée en » devant :
  // « Basée en Rouen et Normandie » ne se lisait pas, et accordait au
  // féminin pour tout le monde (audit du 2026-12-07, A4).
  const based = professional.serviceArea?.label.trim() || professional.location.trim() || null;
  const cabinetPart = cabinet ? `cabinet${city ? ` à ${city}` : ""}` : null;
  const modes = cabinetPart && home ? `${cabinetPart} et à domicile` : cabinetPart ?? (home ? "à domicile" : null);
  const parts = [based, modes].filter((part): part is string => Boolean(part));
  const line = parts.join(" · ");
  return line ? line.charAt(0).toLocaleUpperCase("fr-FR") + line.slice(1) : "";
}

/**
 * En-tête de la page de réservation : qui reçoit, et où.
 *
 * Lot 4 (A29) : la photo, le logo, ou les deux, selon ce que le professionnel
 * a mis (à défaut, les initiales) ; métier et lieu sur une ligne, puis la
 * phrase courte. Sur téléphone, « Infos pratiques » descend à la colonne
 * d'informations et « Appeler » compose le numéro, s'il est public. Le numéro
 * RNA passe dans « Infos pratiques » ; il reste ici quand cette carte est
 * masquée (`showRegistration`) : c'est une garantie, pas un décor.
 *
 * La photo de couverture n'est montrée que sur grand écran : sur téléphone
 * elle repoussait le choix de la consultation sous la ligne de flottaison.
 */
export function BookingHeader({ professional, showRegistration = false }: { professional: PublicProfessional; showRegistration?: boolean }) {
  const hasCover = Boolean(professional.coverPicture?.trim());
  const photo = isImageValue(professional.photo) ? professional.photo : null;
  const logo = isImageValue(professional.logo) ? professional.logo : null;
  const initials = photo ? professional.logo : professional.photo || professional.logo;
  const fullName = `${professional.firstName} ${professional.lastName}`.trim();
  const company = professional.company.trim();
  const place = placeLine(professional);
  const phone = professional.showPhonePublicly ? professional.phone.trim() : "";
  const imageBox = "flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg sm:h-[72px] sm:w-[72px]";

  return (
    <header className="border-b border-animeo-border bg-animeo-surface">
      <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-6">
        <div className="flex items-center gap-4 sm:gap-5">
          <div className="flex shrink-0 gap-2" data-testid="booking-header-images">
            {photo ? <span className={`${imageBox} bg-animeo-soft`}><Image src={photo} alt="" width={72} height={72} unoptimized className="h-full w-full object-cover" /></span> : null}
            {logo ? <span className={`${imageBox} border border-animeo-border bg-white`}><Image src={logo} alt="" width={72} height={72} unoptimized className="h-full w-full object-contain p-1" /></span> : null}
            {!photo && !logo ? <span className={`${imageBox} bg-animeo-dark text-base font-semibold text-white sm:text-lg`}><span aria-hidden="true">{initials}</span></span> : null}
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold leading-tight text-animeo-dark sm:text-2xl">{fullName}</h1>
            <p className="mt-0.5 text-sm text-animeo-dark sm:text-[15px]">
              <span className="font-semibold">{professional.profession}</span>
              {company && company !== fullName ? <span className="hidden text-animeo-muted sm:inline"> · {company}</span> : null}
              {place ? <span className="hidden text-animeo-muted sm:inline"> · {place}</span> : null}
            </p>
            {place ? <p className="mt-0.5 text-sm text-animeo-muted sm:hidden">{place}</p> : null}
            {professional.tagline?.trim() ? <p className="mt-1.5 line-clamp-2 hidden max-w-2xl text-sm leading-5 text-animeo-muted sm:block">{professional.tagline}</p> : null}
            {showRegistration && professional.registrationNumber?.trim() ? <p className="mt-1 text-xs text-animeo-muted">N° RNA {professional.registrationNumber.trim()}</p> : null}
          </div>

          {phone ? (
            <span className="hidden shrink-0 lg:block">
              <a href={`tel:${phone.replace(/\s+/g, "")}`} className={`${buttonBaseClassName} ${buttonVariantClassName.secondary} ${buttonSizeClassName.md}`}>
                <Phone aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />{phone}
              </a>
            </span>
          ) : null}

          {hasCover ? (
            <div className="relative hidden h-28 w-44 shrink-0 overflow-hidden rounded-lg lg:block">
              <Image src={professional.coverPicture!} alt={fullName} fill unoptimized className="object-cover" />
            </div>
          ) : null}
        </div>

        {professional.tagline?.trim() ? <p className="mt-3 line-clamp-2 text-sm leading-5 text-animeo-muted sm:hidden">{professional.tagline}</p> : null}

        {/* Téléphone : ce qu'on cherche avant de réserver, dès l'arrivée. */}
        <div className={`mt-3 grid gap-2 lg:hidden ${phone ? "grid-cols-2" : "grid-cols-1"}`}>
          <a href="#infos-pratiques" className={`${buttonBaseClassName} ${buttonVariantClassName.secondary} ${buttonSizeClassName.md}`}>
            <Info aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />Infos pratiques
          </a>
          {phone ? (
            <a href={`tel:${phone.replace(/\s+/g, "")}`} className={`${buttonBaseClassName} ${buttonVariantClassName.secondary} ${buttonSizeClassName.md}`}>
              <Phone aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />Appeler
            </a>
          ) : null}
        </div>
      </div>
    </header>
  );
}
