import { test } from "node:test";
import assert from "node:assert/strict";
import { isClientAddress } from "../src/lib/map-href";

test("l'adresse du rendez-vous est reconnue comme celle du client, malgré accents et ponctuation", () => {
  assert.equal(isClientAddress("19 chemin des Écoles, 76700 Harfleur", "19 Chemin des ecoles"), true);
  assert.equal(isClientAddress("19 chemin des Écoles", "19 chemin des Écoles"), true);
});

test("une autre adresse, ou un client sans adresse, ne prend jamais la position du client", () => {
  assert.equal(isClientAddress("2 rue du Haras, 76760 Yerville", "19 chemin des Écoles"), false);
  assert.equal(isClientAddress("12 rue Test", "2 rue Test"), false);
  assert.equal(isClientAddress("2 rue Testard", "2 rue Test"), false);
  assert.equal(isClientAddress("2 rue Test", ""), false);
  assert.equal(isClientAddress("2 rue Test", null), false);
});
