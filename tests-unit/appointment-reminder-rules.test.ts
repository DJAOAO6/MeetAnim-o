import { test } from "node:test";
import assert from "node:assert/strict";
import { describeReminderSetting, dueRules, reminderRulesOf, sanitizeReminderRules, MAX_REMINDER_RULES } from "../src/lib/appointment-reminders";
import { dailyDigestProfessionalTemplate, appointmentReminderProfessionalTemplate } from "../src/lib/email/templates";
import type { ReminderSettings } from "../src/data/settings";

const base: ReminderSettings = {
  defaultDelay: "6 mois",
  messageTemplate: "",
  appointmentReminderEnabled: true,
  appointmentReminderDelay: "48 heures avant",
  autoCompleteAppointments: true,
  dailyDigestEnabled: true,
  dailyDigestHour: 19,
};

test("les réglages d'avant deviennent un seul rappel au client, sans rien changer", () => {
  assert.deepEqual(reminderRulesOf(base), [{ id: "legacy", hoursBefore: 48, recipient: "client", message: "" }]);
  assert.deepEqual(reminderRulesOf({ ...base, appointmentReminderEnabled: false }), []);
  assert.deepEqual(reminderRulesOf({ ...base, appointmentReminderRules: [] }), []);
});

test("les règles reçues sont relues : délai libre dans ses bornes, destinataire connu, pas de doublon, 5 au plus", () => {
  const rules = sanitizeReminderRules([
    { id: "a", hoursBefore: 24, recipient: "client", message: "  Carnet de santé  " },
    { id: "a", hoursBefore: 48, recipient: "client", message: "" },
    // Délai tapé librement (2026-12-19) : 5 heures passe, 0 et plus de 30 jours non.
    { id: "b", hoursBefore: 5, recipient: "client", message: "" },
    { id: "z", hoursBefore: 0, recipient: "client", message: "" },
    { id: "y", hoursBefore: 31 * 24, recipient: "client", message: "" },
    { id: "c", hoursBefore: 48, recipient: "pirate", message: "" },
    { id: "<x>", hoursBefore: 48, recipient: "client", message: "" },
    { id: "d", hoursBefore: 2, recipient: "professional", message: "x".repeat(2000) },
  ]);
  assert.deepEqual(rules.map((rule) => rule.id), ["a", "b", "d"]);
  assert.equal(rules[0].message, "Carnet de santé");
  assert.equal(rules[2].message.length, 600);
  const many = sanitizeReminderRules(Array.from({ length: 9 }, (_, index) => ({ id: `r${index}`, hoursBefore: 24, recipient: "client", message: "" })));
  assert.equal(many.length, MAX_REMINDER_RULES);
});

test("un seul rappel part à la fois par destinataire : le plus proche qui s'applique", () => {
  const rules = sanitizeReminderRules([
    { id: "j2", hoursBefore: 48, recipient: "client", message: "" },
    { id: "j1", hoursBefore: 24, recipient: "client", message: "" },
    { id: "pro", hoursBefore: 2, recipient: "professional", message: "" },
  ]);
  assert.deepEqual(dueRules(rules, 40).map((rule) => rule.id), ["j2"]);
  assert.deepEqual(dueRules(rules, 20).map((rule) => rule.id), ["j1"]);
  assert.deepEqual(dueRules(rules, 1).map((rule) => rule.id), ["j1", "pro"]);
  assert.deepEqual(dueRules(rules, 60), []);
  assert.deepEqual(dueRules(rules, -1), []);
});

test("la phrase du formulaire de rendez-vous décrit les rappels au client", () => {
  assert.equal(describeReminderSetting(base), "Un rappel par e-mail est envoyé automatiquement au client : 2 jours avant.");
  const several = { ...base, appointmentReminderRules: sanitizeReminderRules([
    { id: "j1", hoursBefore: 24, recipient: "client", message: "" },
    { id: "j2", hoursBefore: 48, recipient: "client", message: "" },
  ]) };
  assert.equal(describeReminderSetting(several), "2 rappels par e-mail sont envoyés automatiquement au client : 2 jours avant et la veille.");
  assert.match(describeReminderSetting({ ...base, appointmentReminderRules: [] }), /Aucun rappel/);
});

test("objets des e-mails au professionnel : sans tiret long", () => {
  const digest = dailyDigestProfessionalTemplate({ professionalFirstName: "Pauline", dateLabel: "Lundi 21 décembre", dateId: "2026-12-21", pendingCount: 0, visits: [
    { start: "09:00", end: "09:45", clientName: "Marie Dupont", clientPhone: "", animals: "Luna", services: "Ostéopathie", modeLabel: "À domicile", place: "1 rue A, Rouen" },
  ] });
  assert.equal(digest.subject, "Votre journée de demain : 1 séance, lundi 21 décembre");
  assert.match(digest.text, /9 h à 9 h 45 : Marie Dupont/);
  const reminder = appointmentReminderProfessionalTemplate({ professionalFirstName: "Pauline", delayLabel: "2 heures avant", dateLabel: "Lundi 21 décembre", dateId: "2026-12-21", time: "09:00", clientName: "Marie Dupont", clientPhone: "", animalName: "Luna", serviceName: "Ostéopathie", modeLabel: "Au cabinet", place: "", personalMessage: "<b>x</b>" });
  for (const subject of [digest.subject, reminder.subject]) assert.ok(!subject.includes("—"));
  assert.ok(!reminder.html.includes("<b>x</b>"), "le mot du professionnel est échappé");
});
