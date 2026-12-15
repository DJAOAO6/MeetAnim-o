import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { speciesShapes } from "../src/data/species-shapes";
import { layoutAnimals } from "../src/lib/cover-scene";
import type { AnimalSpecies } from "../src/data/species";

// La bannière de la page de réservation redessine les silhouettes : elles
// doivent rester celles des illustrations d'espèces, au tracé près.
const files: Record<AnimalSpecies, string> = { "Chat": "chat", "Petit ruminant": "petit-ruminant", "Cheval": "cheval", "Chien": "chien", "NAC": "nac" };

test("chaque tracé est identique à celui du SVG de public/illustrations/especes", () => {
  for (const [species, file] of Object.entries(files) as Array<[AnimalSpecies, string]>) {
    const svg = readFileSync(`public/illustrations/especes/${file}.svg`, "utf8");
    const paths = [...svg.matchAll(/ d="([^"]+)"/g)].map((match) => match[1]);
    assert.ok(paths.includes(speciesShapes[species].path), species);
  }
});

test("la bannière ne pose que les espèces demandées, sans animal si aucune", () => {
  assert.deepEqual(layoutAnimals([]).animals, []);
  assert.deepEqual(layoutAnimals(["Chien", "Cheval"]).animals.map((animal) => animal.name), ["Cheval", "Chien"]);
});
