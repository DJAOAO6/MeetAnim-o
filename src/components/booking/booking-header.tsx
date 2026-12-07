import Image from "next/image";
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
 * Refonte de décembre 2026 : une seule image (la photo, à défaut le logo, à
 * défaut les initiales) au lieu d'un logo coiffé d'une pastille photo, et
 * plus de rangées de pastilles « Cabinet », « Chien », « Chat »… — elles
 * répétaient ce que la liste des prestations dit juste dessous, avec le prix
 * en plus. Le numéro RNA reste, en clair : c'est une garantie, pas un décor.
 *
 * La photo de couverture n'est montrée que sur grand écran : sur téléphone
 * elle repoussait le choix de la consultation sous la ligne de flottaison.
 */
export function BookingHeader({ professional }: { professional: PublicProfessional }) {
  const hasCover = Boolean(professional.coverPicture?.trim());
  const avatar = isImageValue(professional.photo) ? professional.photo : isImageValue(professional.logo) ? professional.logo : null;
  const initials = isImageValue(professional.photo) ? professional.logo : professional.photo || professional.logo;
  const fullName = `${professional.firstName} ${professional.lastName}`.trim();
  const company = professional.company.trim();
  const place = placeLine(professional);

  return (
    <header className="border-b border-animeo-border bg-animeo-surface">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-4 sm:gap-5 sm:px-6 sm:py-6">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-animeo-dark text-base font-semibold text-white sm:h-[72px] sm:w-[72px] sm:text-lg">
          {avatar ? <Image src={avatar} alt="" width={72} height={72} unoptimized className="h-full w-full object-cover" /> : <span aria-hidden="true">{initials}</span>}
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold leading-tight text-animeo-dark sm:text-2xl">{fullName}</h1>
          <p className="mt-0.5 text-sm font-bold text-animeo-dark">
            {professional.profession}
            {company && company !== fullName ? <span className="font-semibold text-animeo-muted"> · {company}</span> : null}
          </p>
          {place ? <p className="mt-0.5 text-sm text-animeo-muted">{place}</p> : null}
          {professional.tagline?.trim() ? <p className="mt-1.5 line-clamp-2 max-w-2xl text-sm leading-5 text-animeo-muted">{professional.tagline}</p> : null}
          {professional.registrationNumber?.trim() ? <p className="mt-1 text-xs text-animeo-muted">N° RNA {professional.registrationNumber.trim()}</p> : null}
        </div>

        {hasCover ? (
          <div className="relative hidden h-28 w-44 shrink-0 overflow-hidden rounded-lg lg:block">
            <Image src={professional.coverPicture!} alt={fullName} fill unoptimized className="object-cover" />
          </div>
        ) : null}
      </div>
    </header>
  );
}
