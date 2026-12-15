import { strict as assert } from "node:assert";
import { test } from "node:test";
import { groupOpeningHours, type PublicHoursRow } from "../src/lib/public-hours";

const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const week = (hours: Array<string | null>): PublicHoursRow[] => DAYS.map((label, index) => ({ label, hours: hours[index] }));

test("semaine uniforme : une seule ligne, heures lisibles", () => {
  const rows = week(["09:00 – 20:00", "09:00 – 20:00", "09:00 – 20:00", "09:00 – 20:00", "09:00 – 20:00", "09:00 – 20:00", null]);
  assert.deepEqual(groupOpeningHours(rows), [{ days: "Lundi au samedi", hours: "9 h – 20 h" }]);
});

test("une pause reste visible, les demi-heures aussi", () => {
  const rows = week(["09:00 – 12:00, 14:00 – 19:30", "09:00 – 12:00, 14:00 – 19:30", null, null, null, null, null]);
  assert.deepEqual(groupOpeningHours(rows), [{ days: "Lundi et mardi", hours: "9 h – 12 h, 14 h – 19 h 30" }]);
});

test("un jour fermé au milieu coupe le groupe, même aux mêmes horaires", () => {
  const rows = week(["09:00 – 18:00", "09:00 – 18:00", null, "09:00 – 18:00", "10:00 – 16:00", null, null]);
  assert.deepEqual(groupOpeningHours(rows), [
    { days: "Lundi et mardi", hours: "9 h – 18 h" },
    { days: "Jeudi", hours: "9 h – 18 h" },
    { days: "Vendredi", hours: "10 h – 16 h" },
  ]);
});

test("tout fermé : aucune ligne", () => {
  assert.deepEqual(groupOpeningHours(week([null, null, null, null, null, null, null])), []);
});
