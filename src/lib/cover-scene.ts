import type { AnimalSpecies } from "@/data/species";
import { speciesShapes } from "@/data/species-shapes";

/**
 * Géométrie de la bannière illustrée (repère 1440 × 200) : les animaux que le
 * professionnel soigne, posés sur la crête de la colline de devant, le soleil
 * derrière le cheval s'il est là, sinon derrière le groupe.
 */
const ORDER: AnimalSpecies[] = ["Chat", "Petit ruminant", "Cheval", "Chien", "NAC"];
const GAP = 15, CENTER = 1061, MAX_HEIGHT = 100;

// Crête de la colline de devant : C 1100 150, 1180 148, 1440 168 depuis 760 178.
function groundAt(x: number): number {
  let low = 0, high = 1;
  for (let i = 0; i < 24; i += 1) {
    const t = (low + high) / 2, u = 1 - t;
    const px = u ** 3 * 760 + 3 * u * u * t * 1100 + 3 * u * t * t * 1180 + t ** 3 * 1440;
    if (px < x) low = t; else high = t;
  }
  const t = (low + high) / 2, u = 1 - t;
  return u ** 3 * 178 + 3 * u * u * t * 150 + 3 * u * t * t * 148 + t ** 3 * 168;
}

export type CoverAnimal = { name: AnimalSpecies; path: string; transform: string };

export function layoutAnimals(species: readonly AnimalSpecies[]): { animals: CoverAnimal[]; sunX: number } {
  const present = ORDER.filter((name) => species.includes(name));
  if (present.length === 0) return { animals: [], sunX: CENTER };
  const tallest = Math.max(...present.map((name) => speciesShapes[name].height));
  const boost = Math.min(present.length === 1 ? 1.35 : present.length === 2 ? 1.2 : 1, MAX_HEIGHT / tallest);
  const sized = present.map((name) => {
    const [minX, maxX, minY, maxY] = speciesShapes[name].box;
    const scale = (speciesShapes[name].height * boost) / (maxY - minY);
    return { name, minX, maxY, scale, width: (maxX - minX) * scale };
  });
  const total = sized.reduce((sum, item) => sum + item.width, 0) + GAP * (sized.length - 1);
  let x = CENTER - total / 2;
  let sunX = CENTER;
  const animals = sized.map((item) => {
    const middle = x + item.width / 2;
    if (item.name === "Cheval") sunX = middle + 6;
    const foot = groundAt(middle) + 3; // les pattes s'enfoncent à peine
    const transform = `translate(${(x - item.minX * item.scale).toFixed(1)} ${(foot - item.maxY * item.scale).toFixed(1)}) scale(${item.scale.toFixed(4)})`;
    x += item.width + GAP;
    return { name: item.name, path: speciesShapes[item.name].path, transform };
  });
  return { animals, sunX };
}
