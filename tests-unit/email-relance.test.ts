import { test } from "node:test";
import assert from "node:assert/strict";
import * as templates from "../src/lib/email/templates";
import { elapsedLabel, reminderEmailTemplate } from "../src/lib/email/templates";
import { renderAll } from "./email-fixtures";

const base = { professionalCompany: "PF Ostéo Animale", message: "Bonjour Camille" };

test("relance : l'objet dit le suivi, le temps écoulé et l'animal", () => {
  const email = reminderEmailTemplate({ ...base, followUp: { animalName: "Filou", lastSession: new Date(2026, 5, 10), now: new Date(2026, 11, 16) } });
  assert.equal(email.subject, "Rappel : prévoir un rendez-vous de suivi, 6 mois depuis la dernière séance de Filou");
  assert.match(email.html, /Prévoir un rendez-vous de suivi pour Filou/);
  assert.doesNotMatch(email.subject + email.html, /petit rappel/i);
});

test("relance : sans animal ou moins d'un mois, un objet qui reste juste", () => {
  assert.equal(reminderEmailTemplate(base).subject, "Rappel : prévoir un rendez-vous de suivi avec PF Ostéo Animale");
  const recent = reminderEmailTemplate({ ...base, followUp: { animalName: "Filou", lastSession: new Date(2026, 11, 1), now: new Date(2026, 11, 16) } });
  assert.equal(recent.subject, "Rappel : prévoir un rendez-vous de suivi pour Filou");
});

test("temps écoulé : mois pleins, puis années", () => {
  assert.equal(elapsedLabel(new Date(2026, 0, 20), new Date(2026, 3, 19)), "2 mois");
  assert.equal(elapsedLabel(new Date(2025, 11, 16), new Date(2026, 11, 16)), "1 an");
  assert.equal(elapsedLabel(new Date(2024, 11, 16), new Date(2026, 11, 16)), "2 ans");
  assert.equal(elapsedLabel(new Date(2025, 5, 16), new Date(2026, 11, 16)), "18 mois");
});

test("aucun objet d'e-mail ne contient de tiret long (décision de Loïc)", () => {
  for (const [name, email] of renderAll(templates)) {
    assert.doesNotMatch(email.subject, /—/, name);
    // Le texte d'aperçu, affiché à côté de l'objet dans la boîte de réception.
    const preheader = /<div style="display:none[^>]*>([^<]*)</.exec(email.html)?.[1] ?? "";
    assert.doesNotMatch(preheader, /—/, name);
    // « 14 h » et « jeudi » en minuscule, pas « 14:00 » ni « Jeudi » au milieu de l'objet.
    assert.doesNotMatch(email.subject, /\d{1,2}:\d{2}|(?<!^)\b(Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche)\b/, name);
  }
});
