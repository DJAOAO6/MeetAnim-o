import Image from "next/image";
import type { PublicProfessional } from "@/data/public-booking";
import type { AnimalSpecies } from "@/data/species";
import { layoutAnimals } from "@/lib/cover-scene";

/**
 * Bannière de la page de réservation (décision de Loïc du 15 décembre 2026,
 * visible aussi sur téléphone). La photo de couverture si le professionnel en
 * a mis une ; sinon un décor aux couleurs du thème : ciel, soleil, collines,
 * et seulement les animaux qu'il soigne (espèces de ses prestations
 * publiques). Aucune prestation : le décor sans animal.
 *
 * Deux cadrages, montrés par CSS (requêtes de conteneur, voir
 * BookingLayout) : sur téléphone, le groupe d'animaux au centre ; à partir de
 * 768 px de page, tout le paysage, calé à droite.
 */
const MOBILE_HEIGHT = "aspect-[564/162]";
const DESKTOP_HEIGHT = "@min-[48rem]:aspect-auto @min-[48rem]:h-[clamp(176px,12.25cqw,260px)]";

export function coverSpecies(professional: Pick<PublicProfessional, "services">): AnimalSpecies[] {
  return [...new Set(professional.services.flatMap((service) => service.animalTypes))];
}

function Scene({ viewBox, preserveAspectRatio, className, species }: { viewBox: string; preserveAspectRatio: string; className: string; species: AnimalSpecies[] }) {
  const { animals, sunX } = layoutAnimals(species);
  return (
    <svg viewBox={viewBox} preserveAspectRatio={preserveAspectRatio} className={className} aria-hidden="true" focusable="false">
      <rect x="-400" y="-200" width="2400" height="600" fill="var(--cover-sky)" />
      <circle cx={sunX} cy="88" r="58" fill="var(--theme-accent)" />
      <path d="M-400 150C-100 60 180 70 420 118S860 150 1060 112 1500 60 2000 130V420H-400Z" fill="var(--cover-hill-1)" />
      <path d="M-400 190C0 110 330 128 640 160S1040 152 1220 146 1600 170 2000 150V420H-400Z" fill="var(--cover-hill-2)" />
      {animals.map((animal) => (
        <path key={animal.name} data-species={animal.name} transform={animal.transform} d={animal.path} fillRule="evenodd" fill="var(--cover-animals)" />
      ))}
      <path d="M-400 196C60 176 420 206 760 178S1180 148 1440 168 1800 190 2000 176V420H-400Z" fill="var(--theme-primary)" />
    </svg>
  );
}

export function BookingCover({ professional }: { professional: Pick<PublicProfessional, "services" | "coverPicture"> }) {
  const picture = professional.coverPicture?.trim();
  if (picture) {
    return (
      <div className={`relative w-full overflow-hidden ${MOBILE_HEIGHT} ${DESKTOP_HEIGHT}`} data-testid="booking-cover">
        <Image src={picture} alt="" fill unoptimized priority className="object-cover" />
      </div>
    );
  }
  const species = coverSpecies(professional);
  return (
    <div className="w-full overflow-hidden" data-testid="booking-cover">
      <Scene viewBox="703 14 564 162" preserveAspectRatio="xMidYMid meet" className={`block w-full @min-[48rem]:hidden ${MOBILE_HEIGHT}`} species={species} />
      <Scene viewBox="0 24 1440 176" preserveAspectRatio="xMaxYMax slice" className={`hidden w-full @min-[48rem]:block ${DESKTOP_HEIGHT}`} species={species} />
    </div>
  );
}
