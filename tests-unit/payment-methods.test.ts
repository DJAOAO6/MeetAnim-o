import assert from "node:assert/strict";
import test from "node:test";
import { cleanPaymentMethods } from "../src/lib/payment-methods";

test("moyens de paiement : ordre de la liste, sans doublon ni valeur inconnue", () => {
  assert.deepEqual(cleanPaymentMethods(["card", "cash", "card", "bitcoin", 3]), ["cash", "card"]);
});

test("moyens de paiement : une valeur absente ou mal formée donne une liste vide", () => {
  for (const value of [undefined, null, "cash", { cash: true }]) assert.deepEqual(cleanPaymentMethods(value), []);
});
