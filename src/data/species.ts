export type AnimalSpecies = "Chien" | "Chat" | "Cheval" | "NAC" | "Petit ruminant";

export const animalSpeciesList: AnimalSpecies[] = ["Chien", "Chat", "Cheval", "NAC", "Petit ruminant"];

export const defaultSpeciesColors: Record<AnimalSpecies, string> = {
  Chien: "#4FAF9F",
  Chat: "#5B8DEF",
  Cheval: "#F4B860",
  NAC: "#8067B0",
  "Petit ruminant": "#C97B4A",
};

export function resolveSpeciesColor(colors: Partial<Record<AnimalSpecies, string>>, species: AnimalSpecies): string {
  return colors[species] ?? defaultSpeciesColors[species];
}

/**
 * Illustrations des espèces dessinées par Pauline (décembre 2026) : une
 * silhouette (#2C4542) posée sur un rond pastel propre à chaque espèce.
 * Les fichiers sont dans public/illustrations/especes.
 */
export const speciesArt: Record<AnimalSpecies, { src: string; tint: string }> = {
  Chien: { src: "/illustrations/especes/chien.svg", tint: "#D3E3F2" },
  Chat: { src: "/illustrations/especes/chat.svg", tint: "#CBE8DF" },
  Cheval: { src: "/illustrations/especes/cheval.svg", tint: "#F0E9C8" },
  NAC: { src: "/illustrations/especes/nac.svg", tint: "#FFD8EB" },
  "Petit ruminant": { src: "/illustrations/especes/petit-ruminant.svg", tint: "#E7DDF0" },
};

export function speciesArtFor(species: string | null | undefined): { src: string; tint: string } | null {
  return species && species in speciesArt ? speciesArt[species as AnimalSpecies] : null;
}
