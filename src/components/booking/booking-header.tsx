import Image from "next/image";
import { ArrowDown, Building2, House, Mail, Phone } from "lucide-react";
import { BookingCover } from "@/components/booking/booking-cover";
import { FacebookIcon, InstagramIcon, LinkedInIcon } from "@/components/ui/social-icons";
import type { PublicProfessional } from "@/data/public-booking";
import type { PublicPageFont } from "@/data/public-page";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";

function isImageValue(value: string): boolean {
  return value.startsWith("data:image") || value.startsWith("http://") || value.startsWith("https://");
}

/**
 * Où le professionnel reçoit : « Cabinet à Rouen », « À domicile autour de
 * Rouen ». Rien n'est dit d'un mode qu'il ne pratique pas, ni d'un mode fermé
 * en ce moment. Le mot « cabinet » reste dans l'en-tête quand il y en a un.
 */
export function placeItems(professional: PublicProfessional): Array<{ kind: "cabinet" | "home"; label: string }> {
  const items: Array<{ kind: "cabinet" | "home"; label: string }> = [];
  if (hasCabinet(professional.practiceMode) && professional.cabinetAvailable) {
    const city = professional.cabinetCity.trim();
    items.push({ kind: "cabinet", label: city ? `Cabinet à ${city}` : "Cabinet" });
  }
  if (visitsHomes(professional.practiceMode) && professional.homeAvailable) {
    // Le secteur tel que le professionnel l'a choisi, sinon tel qu'il l'écrit.
    const area = professional.serviceArea;
    const sector = area
      ? area.radiusKm ? `, jusqu’à ${area.radiusKm} km de ${area.label}` : ` autour de ${area.label}`
      : professional.location.trim() ? ` · ${professional.location.trim()}` : "";
    items.push({ kind: "home", label: `À domicile${sector}` });
  }
  return items;
}

function initialsOf(professional: PublicProfessional): string {
  // Sans image, ces champs portent les initiales choisies par le professionnel.
  const typed = [professional.photo, professional.logo].find((value) => value.trim() && !isImageValue(value));
  if (typed) return typed.trim().slice(0, 3);
  return `${professional.firstName.charAt(0)}${professional.lastName.charAt(0)}`.toLocaleUpperCase("fr-FR");
}

const outlineBase = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] border border-[var(--booking-line)] bg-white text-sm font-semibold text-animeo-dark transition hover:border-[var(--theme-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]";
const outline = `${outlineBase} px-4`;

function SocialLinks({ professional, className = "" }: { professional: PublicProfessional; className?: string }) {
  const links = [
    { name: "Instagram", href: professional.instagram, Icon: InstagramIcon },
    { name: "Facebook", href: professional.facebook, Icon: FacebookIcon },
    { name: "LinkedIn", href: professional.linkedin, Icon: LinkedInIcon },
  ].filter((link): link is typeof link & { href: string } => Boolean(link.href));
  if (links.length === 0) return null;
  return (
    <ul className={`flex gap-2 ${className}`}>
      {links.map(({ name, href, Icon }) => (
        <li key={name}>
          <a href={href} target="_blank" rel="noopener noreferrer" title={name} aria-label={`${name} (nouvel onglet)`} className={`${outlineBase} h-11 w-11`}>
            <Icon className="h-5 w-5" />
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * En-tête de la page de réservation, composition « couverture » (décision de
 * Loïc du 15 décembre 2026) : la bannière, puis la photo ronde qui la
 * chevauche, le nom, le métier, une phrase, les lieux et le contact.
 *
 * La bannière est visible aussi sur téléphone (remplace la règle du lot 4) ;
 * à 390 × 844, la première consultation reste visible sans défiler. Tout
 * champ vide disparaît sans laisser de trou. Le numéro RNA reste ici quand
 * « Infos pratiques » est masquée (`showRegistration`) : c'est une garantie.
 */
export function BookingHeader({ professional, showRegistration = false, font = "inter", infoLink = true }: { professional: PublicProfessional; showRegistration?: boolean; font?: PublicPageFont; infoLink?: boolean }) {
  const photo = isImageValue(professional.photo) ? professional.photo : null;
  const logo = isImageValue(professional.logo) ? professional.logo : null;
  const fullName = `${professional.firstName} ${professional.lastName}`.trim();
  const company = professional.company.trim();
  const subtitle = [professional.profession.trim(), company && company !== fullName ? company : ""].filter(Boolean).join(" · ");
  const bio = professional.bio.trim();
  const sentence = professional.tagline?.trim() || (bio && bio.length <= 140 ? bio : "");
  const places = placeItems(professional);
  const phone = professional.showPhonePublicly ? professional.phone.trim() : "";
  const telHref = phone ? `tel:${phone.replace(/\s+/g, "")}` : "";
  const email = professional.email.trim();
  const hasSocials = Boolean(professional.instagram || professional.facebook || professional.linkedin);
  // Bricolage Grotesque pour le nom, seulement avec la police par défaut du thème.
  const nameFont = font === "inter" ? { fontFamily: "var(--font-bricolage), var(--font-inter), system-ui, sans-serif" } : undefined;

  const avatar = (
    <div className="relative shrink-0" data-testid="booking-header-images">
      <span className="flex h-[88px] w-[88px] items-center justify-center overflow-hidden rounded-full border-[5px] border-white bg-[var(--booking-tint)] @min-[48rem]:h-[132px] @min-[48rem]:w-[132px] @min-[48rem]:border-[6px]">
        {photo ? (
          <Image src={photo} alt="" width={132} height={132} unoptimized className="h-full w-full object-cover" />
        ) : logo ? (
          <Image src={logo} alt="" width={132} height={132} unoptimized className="h-full w-full bg-white object-contain p-3" />
        ) : (
          <span aria-hidden="true" className="text-2xl font-semibold text-[var(--theme-primary)] @min-[48rem]:text-3xl">{initialsOf(professional)}</span>
        )}
      </span>
      {photo && logo ? (
        <span className="absolute -bottom-0.5 -right-0.5 flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-[3px] border-white bg-white @min-[48rem]:h-11 @min-[48rem]:w-11">
          <Image src={logo} alt="" width={44} height={44} unoptimized className="h-full w-full object-contain" />
        </span>
      ) : null}
    </div>
  );

  return (
    <header className="border-b border-[var(--booking-line)] bg-white">
      <BookingCover professional={professional} />
      <div className="mx-auto max-w-6xl px-4 pb-5 @min-[40rem]:px-6 @min-[48rem]:pb-6">
        {/* Une seule grille : sur téléphone, la photo et les réseaux en haut,
            le texte dessous ; sur ordinateur, photo, texte, puis le contact. */}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 @min-[64rem]:grid-cols-[auto_minmax(0,1fr)_268px]">
          <div className="col-start-1 row-start-1 -mt-10 @min-[48rem]:-mt-[52px]">{avatar}</div>
          <SocialLinks professional={professional} className="col-start-2 row-start-1 mt-3 justify-self-end @min-[48rem]:hidden" />

          <div className="col-span-2 row-start-2 mt-3 min-w-0 @min-[48rem]:col-span-1 @min-[48rem]:col-start-2 @min-[48rem]:row-start-1 @min-[48rem]:mt-0 @min-[48rem]:pt-5">
            <HeaderText professional={professional} fullName={fullName} subtitle={subtitle} sentence={sentence} places={places} nameFont={nameFont} showRegistration={showRegistration} />
            {/* Seulement s'il y a une colonne d'infos où aller. */}
            {infoLink ? (
              <a href="#infos-pratiques" className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--theme-primary)] @min-[64rem]:hidden">
                Voir les infos pratiques<ArrowDown aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
              </a>
            ) : null}
          </div>

          {phone || email || hasSocials ? (
            <div className="col-start-3 row-start-1 hidden flex-col gap-2 pt-5 @min-[64rem]:flex">
              {phone ? <a href={telHref} className={`${outline} w-full`}><Phone aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />{phone}</a> : null}
              {email || hasSocials ? (
                <div className="flex gap-2">
                  {email ? <a href={`mailto:${email}`} className={`${outline} flex-1`}><Mail aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />E-mail</a> : null}
                  <SocialLinks professional={professional} />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Téléphone et tablette : appeler et écrire, côte à côte. */}
        {phone || email ? (
          <div className={`mt-2 grid gap-2 @min-[64rem]:hidden ${phone && email ? "grid-cols-2" : "grid-cols-1"} @min-[48rem]:max-w-md`}>
            {phone ? <a href={telHref} className={outline}><Phone aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />Appeler</a> : null}
            {email ? <a href={`mailto:${email}`} className={outline}><Mail aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />E-mail</a> : null}
          </div>
        ) : null}
        {hasSocials ? <SocialLinks professional={professional} className="mt-2 hidden @min-[48rem]:flex @min-[64rem]:hidden" /> : null}
      </div>
    </header>
  );
}

function HeaderText({ professional, fullName, subtitle, sentence, places, nameFont, showRegistration }: {
  professional: PublicProfessional;
  fullName: string;
  subtitle: string;
  sentence: string;
  places: Array<{ kind: "cabinet" | "home"; label: string }>;
  nameFont?: React.CSSProperties;
  showRegistration: boolean;
}) {
  return (
    <>
      <div className="@min-[48rem]:flex @min-[48rem]:flex-wrap @min-[48rem]:items-baseline @min-[48rem]:gap-x-4">
        <h1 className="text-[26px] font-[700] leading-tight text-[var(--booking-ink)] @min-[48rem]:text-[32px]" style={nameFont}>{fullName}</h1>
        {subtitle ? <p className="mt-0.5 text-sm text-animeo-muted @min-[48rem]:mt-0 @min-[48rem]:text-[15px]">{subtitle}</p> : null}
      </div>
      {sentence ? <p className="mt-2 max-w-2xl text-[15px] leading-6 text-animeo-dark">{sentence}</p> : null}
      {places.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-animeo-dark">
          {places.map((place) => (
            <li key={place.kind} className="flex items-center gap-1.5">
              {place.kind === "cabinet" ? <Building2 aria-hidden="true" className="h-4 w-4 text-[var(--theme-primary)]" strokeWidth={1.8} /> : <House aria-hidden="true" className="h-4 w-4 text-[var(--theme-primary)]" strokeWidth={1.8} />}
              {place.label}
            </li>
          ))}
        </ul>
      ) : null}
      {showRegistration && professional.registrationNumber?.trim() ? <p className="mt-1.5 text-xs text-animeo-muted">N° RNA {professional.registrationNumber.trim()}</p> : null}
    </>
  );
}
