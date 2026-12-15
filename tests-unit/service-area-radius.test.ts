import { strict as assert } from "node:assert";
import { test } from "node:test";
import { cleanServiceArea, serviceAreaRadiusOptions } from "../src/lib/service-area";

// Recette du 2026-12-15 (QA-04) : un rayon hors de la liste n'est ni masqué
// dans le sélecteur ni effacé à l'enregistrement.
const rouen = { serviceAreaLabel: "Rouen", serviceAreaLatitude: 49.4431, serviceAreaLongitude: 1.0993 };

test("rayon de la liste : gardé", () => {
  assert.equal(cleanServiceArea({ ...rouen, serviceAreaRadiusKm: 30 })?.radiusKm, 30);
});

test("ancien rayon de 40 km : gardé, pas remplacé par « pas de limite »", () => {
  assert.equal(cleanServiceArea({ ...rouen, serviceAreaRadiusKm: 40 })?.radiusKm, 40);
});

test("pas de limite, ou rayon absurde : aucune limite", () => {
  assert.equal(cleanServiceArea({ ...rouen, serviceAreaRadiusKm: null })?.radiusKm, null);
  assert.equal(cleanServiceArea({ ...rouen, serviceAreaRadiusKm: 0 })?.radiusKm, null);
  assert.equal(cleanServiceArea({ ...rouen, serviceAreaRadiusKm: 5000 })?.radiusKm, null);
  assert.equal(cleanServiceArea({ ...rouen, serviceAreaRadiusKm: 12.5 })?.radiusKm, null);
});

test("le sélecteur propose le rayon enregistré, à sa place", () => {
  assert.deepEqual(serviceAreaRadiusOptions(40), [10, 20, 30, 40, 50, 80]);
  assert.deepEqual(serviceAreaRadiusOptions(30), [10, 20, 30, 50, 80]);
  assert.deepEqual(serviceAreaRadiusOptions(null), [10, 20, 30, 50, 80]);
});
