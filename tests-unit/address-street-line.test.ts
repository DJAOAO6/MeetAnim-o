import { strict as assert } from "node:assert";
import { test } from "node:test";
import { streetLineOf, stripLocality } from "../src/data/geocoding";

// Recette du 2026-12-15 (QA-05) : code postal et ville une seule fois.
test("suggestion avec voie : seule la voie va dans le champ adresse", () => {
  assert.equal(streetLineOf({ label: "1 Rue du Port 76600 Le Havre", houseNumber: "1", street: "Rue du Port", postcode: "76600", city: "Le Havre" }), "1 Rue du Port");
  assert.equal(streetLineOf({ label: "Rue du Port 76600 Le Havre", street: "Rue du Port", postcode: "76600", city: "Le Havre" }), "Rue du Port");
});

test("suggestion sans voie détaillée : le libellé sans la localité", () => {
  assert.equal(streetLineOf({ label: "Lieu-dit La Mare 76600 Le Havre", postcode: "76600", city: "Le Havre" }), "Lieu-dit La Mare");
  assert.equal(streetLineOf({ label: "Le Havre", postcode: "76600", city: "Le Havre" }), "Le Havre");
});

test("ligne déjà complète (ancienne saisie) : la localité n'est pas répétée", () => {
  assert.equal(stripLocality("1 Rue du Port 76600 Le Havre", "76600", "Le Havre"), "1 Rue du Port");
  assert.equal(stripLocality("1 Rue du Port, 76600 Le Havre", "76600", "Le Havre"), "1 Rue du Port");
  assert.equal(stripLocality("1 Rue du Port", "76600", "Le Havre"), "1 Rue du Port");
  assert.equal(stripLocality("12 avenue Foch", "", ""), "12 avenue Foch");
});
