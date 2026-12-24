import { strict as assert } from "node:assert";
import { test } from "node:test";
import { formatPublicOpeningHours, groupOpeningHours, openingHoursByPlace, type PublicHoursRow } from "../src/lib/public-hours";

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

const slot = (start: string, end: string, cabinet: boolean, home: boolean) => ({ id: `${start}-${cabinet}`, start, end, cabinet, home });
const days = (slots: (index: number) => ReturnType<typeof slot>[]) => ({ days: DAYS.map((label, index) => ({ id: label, label, enabled: slots(index).length > 0, slots: slots(index) })) });

test("horaires différents au cabinet et à domicile : deux listes avec leur lieu, sans doublon", () => {
  const rows = formatPublicOpeningHours(days((index) => index === 6 ? [] : [
    index === 5 ? slot("09:00", "16:00", false, true) : slot("08:00", "19:00", false, true),
    ...(index === 0 ? [] : [slot("10:00", "19:00", true, false)]),
  ]));
  assert.equal(rows[1].hours, "08:00 – 19:00", "les plages qui se chevauchent ne font qu'une");
  assert.deepEqual(openingHoursByPlace(rows), [
    { places: ["cabinet"], rows: [{ days: "Mardi au samedi", hours: "10 h – 19 h" }] },
    { places: ["home"], rows: [{ days: "Lundi au vendredi", hours: "8 h – 19 h" }, { days: "Samedi", hours: "9 h – 16 h" }] },
  ]);
});

test("mêmes horaires partout, ou un seul lieu proposé : une seule liste, avec ses lieux", () => {
  const both = days((index) => index > 4 ? [] : [slot("09:00", "12:00", true, true), slot("14:00", "18:00", true, true)]);
  const rows = [{ days: "Lundi au vendredi", hours: "9 h – 12 h, 14 h – 18 h" }];
  assert.deepEqual(openingHoursByPlace(formatPublicOpeningHours(both)), [{ places: ["cabinet", "home"], rows }]);
  const mixed = days((index) => index > 4 ? [] : [slot("08:00", "19:00", false, true), slot("09:00", "12:00", true, false), slot("14:00", "18:00", true, false)]);
  assert.deepEqual(openingHoursByPlace(formatPublicOpeningHours(mixed, { cabinet: true, home: false })), [{ places: ["cabinet"], rows }], "le domicile fermé ne compte pas");
});
