import { test } from "node:test";
import assert from "node:assert/strict";
import { fillFollowUpTemplate, followUpDelaysFor, followUpMessageFor, followUpRulesOf, sanitizeFollowUpRules } from "../src/lib/follow-up-rules";
import { initialSettings } from "../src/data/settings";

test("l'ancien réglage devient la première relance", () => {
  const rules = followUpRulesOf({ ...initialSettings.reminders, defaultDelay: "12 mois", messageTemplate: "Coucou" });
  assert.deepEqual(rules, [{ id: "legacy", amount: 12, unit: "mois", message: "Coucou" }]);
});

test("relecture : délai tapé librement, unités mêlées, trois au plus, triés", () => {
  const rules = sanitizeFollowUpRules([
    { id: "a", amount: 12, unit: "mois", message: "B" }, { id: "b", amount: 0, unit: "jours", message: "x" }, { id: "c", amount: 3, unit: "semaines", message: "A" },
    { id: "d", monthsAfter: 5, message: "ancien" }, { id: "e", amount: 40, unit: "mois", message: "trop loin" },
  ]);
  assert.deepEqual(rules.map((rule) => `${rule.amount} ${rule.unit}`), ["3 semaines", "5 mois", "12 mois"]);
});

test("la prestation fixe la première échéance ; « Aucun » coupe tout", () => {
  const rules = [{ id: "a", amount: 6, unit: "mois" as const, message: "" }, { id: "b", amount: 12, unit: "mois" as const, message: "" }];
  const text = (delays: Array<{ amount: number; unit: string }>) => delays.map((delay) => `${delay.amount} ${delay.unit}`);
  assert.deepEqual(text(followUpDelaysFor(rules, undefined)), ["6 mois", "12 mois"]);
  assert.deepEqual(text(followUpDelaysFor(rules, 3)), ["3 mois", "12 mois"]);
  assert.deepEqual(text(followUpDelaysFor(rules, 12)), ["12 mois"]);
  assert.deepEqual(followUpDelaysFor(rules, null), []);
});

test("le message suit le délai le plus proche, repères remplis", () => {
  const rules = [{ id: "a", amount: 6, unit: "mois" as const, message: "six" }, { id: "b", amount: 12, unit: "mois" as const, message: "douze" }];
  assert.equal(followUpMessageFor(rules, 330, "défaut"), "douze");
  assert.equal(followUpMessageFor([], 6, "défaut"), "défaut");
  assert.equal(fillFollowUpTemplate("[Prénom] / [Animal] / [Durée] / [Lien de réservation]", { firstName: "Marie", animalName: "Luna", delay: "6 mois", bookingUrl: "x/y" }), "Marie / Luna / 6 mois / x/y");
});
