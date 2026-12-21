import assert from "node:assert/strict";
import test from "node:test";
import { missingAppointmentParts } from "../src/lib/appointment-draft-missing";

const complete = { clientName: "Camille Morel", animalName: "Rex", serviceName: "Ostéopathie canine", date: "2026-12-21", start: "11:30", place: "cabinet" as const, addressLine: "" };

test("un rendez-vous complet au cabinet ne demande plus rien", () => {
  assert.deepEqual(missingAppointmentParts(complete), []);
});

test("ce qui manque sort dans l'ordre du formulaire", () => {
  assert.deepEqual(missingAppointmentParts({ clientName: " ", animalName: "", serviceName: "", date: "", start: "", place: "home", addressLine: "" }), ["client", "animal", "service", "date", "start", "address"]);
});

test("l'adresse n'est demandée que hors du cabinet", () => {
  assert.deepEqual(missingAppointmentParts({ ...complete, place: "home" }), ["address"]);
  assert.deepEqual(missingAppointmentParts({ ...complete, place: "home", addressLine: "12 rue des Lilas" }), []);
});
