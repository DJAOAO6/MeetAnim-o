import { test } from "node:test";
import assert from "node:assert/strict";
import { fillFollowUpTemplate, followUpMessageFor, followUpMonthsFor, followUpRulesOf, sanitizeFollowUpRules } from "../src/lib/follow-up-rules";
import { initialSettings } from "../src/data/settings";

test("l'ancien réglage devient la première relance", () => {
  const rules = followUpRulesOf({ ...initialSettings.reminders, defaultDelay: "12 mois", messageTemplate: "Coucou" });
  assert.deepEqual(rules, [{ id: "legacy", monthsAfter: 12, message: "Coucou" }]);
});

test("relecture : délais connus, trois au plus, triés", () => {
  const rules = sanitizeFollowUpRules([
    { id: "a", monthsAfter: 12, message: "B" }, { id: "b", monthsAfter: 5, message: "x" }, { id: "c", monthsAfter: 6, message: "A" },
    { id: "d", monthsAfter: 18, message: "C" }, { id: "e", monthsAfter: 24, message: "D" },
  ]);
  assert.deepEqual(rules.map((rule) => rule.monthsAfter), [6, 12, 18]);
});

test("la prestation fixe la première échéance ; « Aucun » coupe tout", () => {
  const rules = [{ id: "a", monthsAfter: 6, message: "" }, { id: "b", monthsAfter: 12, message: "" }];
  assert.deepEqual(followUpMonthsFor(rules, undefined), [6, 12]);
  assert.deepEqual(followUpMonthsFor(rules, 3), [3, 12]);
  assert.deepEqual(followUpMonthsFor(rules, 12), [12]);
  assert.deepEqual(followUpMonthsFor(rules, null), []);
});

test("le message suit le délai le plus proche, repères remplis", () => {
  const rules = [{ id: "a", monthsAfter: 6, message: "six" }, { id: "b", monthsAfter: 12, message: "douze" }];
  assert.equal(followUpMessageFor(rules, 11, "défaut"), "douze");
  assert.equal(followUpMessageFor([], 6, "défaut"), "défaut");
  assert.equal(fillFollowUpTemplate("[Prénom] / [Animal] / [Durée] / [Lien de réservation]", { firstName: "Marie", animalName: "Luna", delay: "6 mois", bookingUrl: "x/y" }), "Marie / Luna / 6 mois / x/y");
});
