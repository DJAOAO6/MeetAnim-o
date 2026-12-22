import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Appointment } from "../src/data/appointments";
import { dayCopyOf } from "../src/lib/offline/day-copy";

const NOW = new Date("2026-12-22T09:00:00Z");
const COPIED = "2026-12-22T08:59:00.000Z";
const appointment = (patch: Partial<Appointment> = {}): Appointment => ({
  id: "rdv-1", date: "2026-12-22", start: "10:00", duration: 60, clientId: "client-1", clientName: "Camille Roy", clientPhone: "06 12 34 56 78",
  animalId: "animal-1", animalName: "Oslo", animalSpecies: "Chien", animalPhoto: "/photo", serviceName: "Ostéopathie canine", mode: "home",
  location: "3 rue des Lilas, 76000 Rouen", price: 77, status: "confirmed", notes: "Code du portail 1234, opéré du cœur", latitude: 49.4, longitude: 1.1, ...patch,
});

test("la copie ne garde que les champs décidés, jamais les notes ni le prix", () => {
  const { visits } = dayCopyOf([appointment()], "u1", COPIED, NOW);
  assert.deepEqual(visits, [{ date: "2026-12-22", start: "10:00", duration: 60, clientName: "Camille Roy", tel: "tel:+33612345678", animal: "Oslo · chien", service: "Ostéopathie canine", address: "3 rue des Lilas, 76000 Rouen", done: false }]);
});

test("aujourd'hui et demain à l'heure de Paris, dans l'ordre", () => {
  const list = [appointment({ date: "2026-12-23", start: "08:00", clientName: "D" }), appointment({ start: "14:00", clientName: "B" }), appointment({ start: "09:00", clientName: "A" }), appointment({ date: "2026-12-21", clientName: "hier" }), appointment({ date: "2026-12-24", clientName: "après" })];
  const copy = dayCopyOf(list, "u1", COPIED, NOW);
  assert.deepEqual(copy.days, ["2026-12-22", "2026-12-23"]);
  assert.deepEqual(copy.visits.map((visit) => visit.clientName), ["A", "B", "D"]);
  // 23 h 30 UTC : déjà le lendemain à Paris.
  assert.deepEqual(dayCopyOf([], "u1", COPIED, new Date("2026-12-22T23:30:00Z")).days, ["2026-12-23", "2026-12-24"]);
});

test("ni demande en attente, ni rendez-vous annulé ; pas d'adresse au cabinet, pas de lien d'appel douteux", () => {
  const copy = dayCopyOf([appointment({ status: "pending" }), appointment({ status: "cancelled" }), appointment({ status: "completed", mode: "cabinet", clientPhone: "poste 12" })], "u1", COPIED, NOW);
  assert.equal(copy.visits.length, 1);
  assert.equal(copy.visits[0].done, true);
  assert.equal("address" in copy.visits[0], false);
  assert.equal("tel" in copy.visits[0], false);
});

test("la page sans réseau lit la même base que le logiciel, et n'écrit jamais de HTML", () => {
  const page = readFileSync("public/ma-journee.html", "utf8");
  const store = readFileSync("src/lib/offline/day-copy-store.ts", "utf8");
  for (const name of ["DATABASE", "STORE", "KEY"]) {
    const value = store.match(new RegExp(`const ${name} = ("[^"]+")`))?.[1];
    assert.ok(value && page.includes(`${name} = ${value}`), name);
  }
  assert.doesNotMatch(page.replace(/<!--[\s\S]*?-->/g, ""), /innerHTML|insertAdjacentHTML|document\.write/);
});
