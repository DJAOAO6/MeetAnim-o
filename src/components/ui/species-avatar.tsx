import Image from "next/image";
import { PawPrint } from "lucide-react";
import type { CSSProperties } from "react";
import { speciesArtFor } from "@/data/species";
import { deNom } from "@/lib/format";

type SpeciesAvatarProps = {
  species?: string | null;
  /** Nom de l'animal, pour le lecteur d'écran. Sans nom, l'avatar est décoratif. */
  name?: string;
  photo?: string | null;
  /** Côté en pixels. */
  size?: number;
  className?: string;
};

/**
 * L'animal tel qu'il apparaît partout dans le logiciel : sa photo s'il en a
 * une, sinon l'illustration de son espèce dessinée par Pauline (silhouette
 * sur un rond pastel propre à l'espèce).
 */
export function SpeciesAvatar({ species, name, photo, size = 44, className = "" }: SpeciesAvatarProps) {
  const art = speciesArtFor(species);
  const label = name ? (photo ? `Photo ${deNom(name)}` : `Pictogramme ${deNom(name)}`) : undefined;
  const box: CSSProperties = { width: size, height: size, backgroundColor: photo ? undefined : art?.tint };

  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-species={art ? species ?? undefined : undefined}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${art || photo ? "" : "bg-animeo-soft text-animeo-muted"} ${className}`}
      style={box}
    >
      {photo ? (
        <Image src={photo} alt="" fill unoptimized sizes={`${size}px`} className="object-cover" />
      ) : art ? (
        <SpeciesGlyph species={species} className="h-[72%] w-[72%]" color={SPECIES_INK} />
      ) : (
        <PawPrint aria-hidden="true" className="h-1/2 w-1/2" strokeWidth={1.75} />
      )}
    </span>
  );
}

/** Couleur des silhouettes, donnée par Pauline. */
export const SPECIES_INK = "#2C4542";

/** La silhouette seule, à la couleur voulue (par défaut celle du texte). */
export function SpeciesGlyph({ species, className = "h-4 w-4", color = "currentColor" }: { species?: string | null; className?: string; color?: string }) {
  const art = speciesArtFor(species);
  if (!art) return <PawPrint aria-hidden="true" className={className} strokeWidth={1.75} />;
  const mask = `url(${art.src}) center / contain no-repeat`;
  return <span aria-hidden="true" className={`inline-block shrink-0 ${className}`} style={{ backgroundColor: color, mask, WebkitMask: mask }} />;
}
