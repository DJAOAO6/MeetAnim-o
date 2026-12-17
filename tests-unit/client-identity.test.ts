import { strict as assert } from "node:assert";
import { test } from "node:test";
import { duplicateOf, duplicatePairs, findDuplicates, nameKey, phoneKey, type ClientIdentity } from "../src/lib/client-identity";

const marie: ClientIdentity = { firstName: "Marie", lastName: "Dupont", email: "marie.dupont@exemple.fr", phone: "06 12 34 56 78", city: "Rouen" };
const blank: ClientIdentity = { firstName: "", lastName: "", email: "", phone: "", city: "" };

test("téléphone : 06, +33 6 et 0033 6 sont le même numéro", () => {
  assert.equal(phoneKey("06 12 34 56 78"), "0612345678");
  assert.equal(phoneKey("+33 6 12 34 56 78"), "0612345678");
  assert.equal(phoneKey("0033612345678"), "0612345678");
  assert.equal(phoneKey("12 34"), "", "trop court pour comparer");
});

test("nom : accents, tirets, casse et ordre ignorés", () => {
  assert.equal(nameKey({ firstName: "Hélène", lastName: "Le-Gall" }), nameKey({ firstName: "helene", lastName: "Le Gall" }));
  assert.equal(nameKey({ firstName: "Dupont", lastName: "Marie" }), nameKey({ firstName: "Marie", lastName: "Dupont" }));
});

test("même e-mail, à la casse et aux espaces près : certain", () => {
  assert.deepEqual(duplicateOf({ ...blank, firstName: "M", lastName: "X", email: " Marie.Dupont@Exemple.fr " }, marie), { level: "certain", reason: "email" });
});

test("même téléphone : probable seulement avec le même nom de famille (foyer)", () => {
  assert.deepEqual(duplicateOf({ ...blank, firstName: "Marie", lastName: "dupont", phone: "+33612345678" }, marie), { level: "probable", reason: "phone" });
  assert.equal(duplicateOf({ ...blank, firstName: "Paul", lastName: "Martin", phone: "0612345678" }, marie), null, "deux personnes d'un foyer");
});

test("même nom dans la même commune, ou faute de frappe : probable ; autre commune : rien", () => {
  assert.deepEqual(duplicateOf({ ...blank, firstName: "Dupont", lastName: "Marie", city: "ROUEN" }, marie), { level: "probable", reason: "name" });
  assert.deepEqual(duplicateOf({ ...blank, firstName: "Marie", lastName: "Dupond", city: "Rouen" }, marie), { level: "probable", reason: "name" });
  assert.deepEqual(duplicateOf({ ...blank, firstName: "Marie", lastName: "Dupont" }, marie), { level: "probable", reason: "name" }, "commune inconnue");
  assert.equal(duplicateOf({ ...blank, firstName: "Marie", lastName: "Dupont", city: "Caen" }, marie), null, "homonyme d'une autre commune");
  assert.equal(duplicateOf({ ...blank, firstName: "Léa", lastName: "Roy", city: "Rouen" }, { ...blank, firstName: "Léo", lastName: "Roy", city: "Rouen" }), null, "noms courts : pas de faute supposée");
});

test("findDuplicates : la fiche modifiée est exclue, les certains d'abord", () => {
  const candidates = [
    { ...marie, id: "a", email: "" },
    { ...marie, id: "b" },
    { ...marie, id: "self" },
  ];
  const matches = findDuplicates(marie, candidates, "self");
  assert.deepEqual(matches.map((match) => [match.client.id, match.level]), [["b", "certain"], ["a", "probable"]]);
});

test("paires de doublons : chaque paire une fois, les certaines d'abord, un foyer n'en est pas une", () => {
  const base = { phone: "", email: "", city: "" };
  const clients = [
    { ...base, id: "a", firstName: "Marie", lastName: "Dupont", city: "Rouen" },
    { ...base, id: "b", firstName: "Dupont", lastName: "Marie", city: "Rouen" },
    { ...base, id: "c", firstName: "Paul", lastName: "Martin", email: "p@x.fr" },
    { ...base, id: "d", firstName: "Pauline", lastName: "Durand", email: " P@X.fr " },
    { ...base, id: "e", firstName: "Jean", lastName: "Leroy", phone: "06 11 22 33 44" },
    { ...base, id: "f", firstName: "Anne", lastName: "Bernard", phone: "+33 6 11 22 33 44" },
  ];
  const pairs = duplicatePairs(clients).map((pair) => `${pair.first.id}${pair.second.id}:${pair.level}`);
  assert.deepEqual(pairs, ["cd:certain", "ab:probable"]);
});
