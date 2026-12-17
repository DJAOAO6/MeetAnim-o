import assert from "node:assert/strict";
import { test } from "node:test";
import { mergedAnimal, mergedContact, pairAnimals, type MergeAnimal, type MergeContact } from "../src/lib/client-merge-plan";

const contact = (overrides: Partial<MergeContact> = {}): MergeContact => ({
  phone: "", email: "", city: "", postalCode: null, address: "",
  latitude: null, longitude: null, geocodedAt: null, geocodePrecision: null, archivedAt: null,
  ...overrides,
});

const animal = (overrides: Partial<MergeAnimal> = {}): MergeAnimal => ({
  id: "a", name: "Rex", species: "Chien", breed: "", age: "", birthDate: null, birthDateApproximate: false, weight: "", sex: "",
  photo: null, history: "", conditions: "", treatments: "", notes: "", reminderLabel: null, reminderDate: null,
  ...overrides,
});

test("coordonnées : la fiche gardée garde les siennes, ses champs vides sont complétés", () => {
  const update = mergedContact(
    contact({ phone: "06 11 22 33 44", city: "" }),
    contact({ phone: "07 00 00 00 00", email: "a@b.fr", city: "Rouen", postalCode: "76000" }),
  );
  assert.deepEqual(update, { email: "a@b.fr", city: "Rouen", postalCode: "76000" });
});

test("position reprise d'un bloc seulement si la fiche gardée n'en a pas", () => {
  const at = new Date("2026-01-01");
  assert.deepEqual(
    mergedContact(contact(), contact({ latitude: 49.4, longitude: 1.1, geocodedAt: at, geocodePrecision: "EXACT" })),
    { latitude: 49.4, longitude: 1.1, geocodedAt: at, geocodePrecision: "EXACT" },
  );
  assert.deepEqual(mergedContact(contact({ latitude: 48, longitude: 2 }), contact({ latitude: 49.4, longitude: 1.1 })), {});
});

test("archivée + en cours : le client redevient en cours ; deux archivées : rien ne change", () => {
  const at = new Date();
  assert.deepEqual(mergedContact(contact({ archivedAt: at }), contact()), { archivedAt: null });
  assert.deepEqual(mergedContact(contact({ archivedAt: at }), contact({ archivedAt: at })), {});
  assert.deepEqual(mergedContact(contact(), contact({ archivedAt: at })), {});
});

test("animaux réunis : même nom (accents, casse, espaces ignorés) et même espèce, une seule fois chacun", () => {
  const keep = [animal({ id: "k1", name: "Éclair" }), animal({ id: "k2", name: "Mimi", species: "Chat" })];
  const remove = [
    animal({ id: "r1", name: "  eclair " }),
    animal({ id: "r2", name: "Eclair" }),
    animal({ id: "r3", name: "Mimi", species: "Chien" }),
  ];
  assert.deepEqual(pairAnimals(keep, remove).map((pair) => [pair.keep.id, pair.remove.id]), [["k1", "r1"]]);
});

test("animal : champs courts complétés, textes longs mis bout à bout sans doublon", () => {
  const update = mergedAnimal(
    animal({ breed: "Labrador", history: "Boiterie 2025", notes: "Calme" }),
    animal({ breed: "Croisé", weight: "30 kg", history: "Chute en 2024", notes: "Calme", photo: "data:image/png;base64,AA==" }),
  );
  assert.deepEqual(update, { weight: "30 kg", history: "Boiterie 2025\n\nChute en 2024", photo: "data:image/png;base64,AA==" });
});
