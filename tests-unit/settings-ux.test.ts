import { test } from "node:test";
import assert from "node:assert/strict";
import { initialSettings, type DayAvailability } from "../src/data/settings";
import { DEFAULT_PUBLIC_PAGE } from "../src/data/public-page";
import { publicVisibility } from "../src/lib/public-visibility";
import { copyDaySlots, daySummary } from "../src/lib/availability-editing";
import { followUpDelaysFor } from "../src/lib/follow-up-rules";

const context = { page: DEFAULT_PUBLIC_PAGE, cabinetAvailable: true, homeAvailable: true, hasOpeningHours: true };
const profile = { ...initialSettings.profile, practiceMode: "BOTH" as const, phone: "0600000000", showPhonePublicly: true, address: "1 rue Fictive", city: "Rouen", postalCode: "76000", showAddressPublicly: true };

test("chaque information dit si le client la voit, et sinon pourquoi", () => {
  assert.equal(publicVisibility(profile, context).phone.state, "visible");
  assert.equal(publicVisibility({ ...profile, showPhonePublicly: false }, context).phone.state, "hidden");
  const missing = publicVisibility({ ...profile, phone: "" }, context).phone;
  assert.deepEqual([missing.state, missing.target], ["missing", "cabinet"]);
  assert.equal(publicVisibility({ ...profile, practiceMode: "HOME_ONLY" }, context).address.state, "off");
});

test("une section masquée dans la page en ligne renvoie vers « Mise en page »", () => {
  const page = { sections: DEFAULT_PUBLIC_PAGE.sections.map((section) => (section.id === "hours" ? { ...section, visible: false } : section)) };
  const hours = publicVisibility(profile, { ...context, page }).hours;
  assert.deepEqual([hours.state, hours.target], ["hidden", "booking-page"]);
});

const day = (id: string, slots: DayAvailability["slots"] = []): DayAvailability => ({ id, label: id, enabled: slots.length > 0, slots });
const morning = { id: "a", start: "09:00", end: "12:00", cabinet: true, home: false };
const afternoon = { id: "b", start: "14:00", end: "18:00", cabinet: true, home: true };

test("le résumé d'un jour suit le mode d'exercice", () => {
  const monday = day("lundi", [afternoon, morning]);
  assert.deepEqual(daySummary(monday, "BOTH").map((line) => [line.hours, line.place]), [["09:00 – 12:00", "Cabinet"], ["14:00 – 18:00", "Cabinet et domicile"]]);
  assert.deepEqual(daySummary(monday, "HOME_ONLY").map((line) => line.hours), ["14:00 – 18:00"]);
});

test("copier une journée ne touche que les jours choisis", () => {
  let n = 0;
  const copied = copyDaySlots([day("lundi", [morning]), day("mardi"), day("mercredi")], "lundi", ["mardi"], () => `n${(n += 1)}`);
  assert.deepEqual(copied.map((item) => item.slots.length), [1, 1, 0]);
  assert.equal(copied[1].enabled, true);
  assert.notEqual(copied[1].slots[0].id, "a");
});

test("délai général, délai propre et « aucune relance »", () => {
  const rules = [{ id: "1", amount: 6, unit: "mois" as const, message: "" }, { id: "2", amount: 12, unit: "mois" as const, message: "" }];
  assert.deepEqual(followUpDelaysFor(rules, undefined).map((delay) => delay.amount), [6, 12]);
  assert.deepEqual(followUpDelaysFor(rules, 3).map((delay) => delay.amount), [3, 12]);
  assert.deepEqual(followUpDelaysFor(rules, null), []);
});
