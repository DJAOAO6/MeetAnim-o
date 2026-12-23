import assert from "node:assert/strict";
import { test } from "node:test";
import { ageBucket, averageGapDays, chartMonths, comparisonWords, delayWords, niceMax, periodLabel, previousRange, resolveRange, shiftAnchor } from "../src/lib/stats-periods";

const filters = (period: string, startDate = "", endDate = "", anchor = "") => ({ period, startDate, endDate, anchor }) as Parameters<typeof resolveRange>[0];
const days = ({ from, to }: { from: Date; to: Date }) => `${from.toISOString().slice(0, 10)} ${to.toISOString().slice(0, 10)}`;
function previous(period: string, today: string, startDate = "", endDate = "", anchor = "") {
  const now = new Date(`${today}T10:00:00Z`);
  const range = previousRange(filters(period).period, resolveRange(filters(period, startDate, endDate, anchor), now), now);
  return `${days(range)}${range.partial ? " en cours" : ""}`;
}

test("le mois en cours se compare à la même date du mois d'avant", () => {
  assert.equal(previous("month", "2026-12-22"), "2026-11-01 2026-11-23 en cours");
  assert.equal(previous("month", "2026-12-31"), "2026-11-01 2026-12-01");
  // Le 30 février n'existe pas : février entier, sans mordre sur mars.
  assert.equal(previous("month", "2026-03-30"), "2026-02-01 2026-03-01 en cours");
});

test("les autres périodes gardent leur durée", () => {
  assert.equal(previous("month", "2026-12-22", "", "", "2026-11"), "2026-10-01 2026-11-01");
  assert.equal(previous("quarter", "2026-12-22"), "2026-07-01 2026-09-23 en cours");
  assert.equal(previous("year", "2026-06-10"), "2025-01-01 2025-06-11 en cours");
  assert.equal(previous("year", "2026-12-22", "", "", "2025-04"), "2024-01-01 2025-01-01");
  assert.equal(previous("custom", "2026-12-22", "2026-12-08", "2026-12-14"), "2026-12-01 2026-12-08");
  assert.equal(previous("custom", "2026-12-22", "2026-12-21", "2026-12-31"), "2026-12-19 2026-12-21 en cours");
});

test("un âge se compte en années révolues", () => {
  const now = new Date("2026-12-22T00:00:00Z");
  const born = (date: string) => ageBucket(new Date(`${date}T00:00:00Z`), now);
  assert.equal(born("2024-06-01"), "0 à 2 ans");
  assert.equal(born("2023-12-01"), "3 à 5 ans");
  assert.equal(born("2017-01-10"), "6 à 9 ans");
  assert.equal(born("2010-01-01"), "10 ans et plus");
  assert.equal(ageBucket(null, now), "Non renseigné");
});

test("les flèches passent d'une période à l'autre, sans dépasser celle en cours", () => {
  const shift = (period: string, anchor: string, direction: -1 | 1) => shiftAnchor(filters(period, "", "", anchor), direction, "2026-12");
  assert.equal(shift("month", "2026-01", -1), "2025-12");
  assert.equal(shift("month", "2026-11", 1), "2026-12");
  assert.equal(shift("month", "2026-12", 1), null);
  assert.equal(shift("quarter", "2026-12", -1), "2026-07");
  // De retour sur le trimestre ou l'année en cours, c'est le mois en cours qui sert de repère.
  assert.equal(shift("quarter", "2026-07", 1), "2026-12");
  assert.equal(shift("year", "2025-01", 1), "2026-12");
  assert.equal(shift("custom", "2026-12", -1), null);
});

test("la période et sa comparaison se disent en toutes lettres", () => {
  const now = new Date("2026-12-23T10:00:00Z");
  const words = (period: "month" | "quarter" | "year" | "custom", anchor = "") => comparisonWords(period, previousRange(period, resolveRange(filters(period, "", "", anchor), now), now));
  assert.equal(periodLabel(filters("month"), now), "Décembre 2026");
  assert.equal(periodLabel(filters("quarter"), now), "Oct. à déc. 2026");
  assert.equal(periodLabel(filters("year", "", "", "2025-03"), now), "2025");
  assert.equal(periodLabel(filters("custom", "2025-12-29", "2026-01-04"), now), "29 déc. 2025 au 4 janv. 2026");
  assert.equal(words("month"), "par rapport au 23 novembre");
  assert.equal(words("month", "2026-11"), "par rapport à octobre");
  assert.equal(words("year"), "par rapport au 23 décembre 2025");
  assert.equal(words("year", "2025-01"), "par rapport à 2024");
});

test("les graphiques montrent douze mois, l'année entière quand on affiche une année", () => {
  const ends = (period: string, today: string, anchor = "") => { const ids = chartMonths(filters(period, "", "", anchor), new Date(`${today}T10:00:00Z`)); return `${ids.length} ${ids[0]} ${ids[11]}`; };
  assert.equal(ends("month", "2026-12-23"), "12 2026-01 2026-12");
  assert.equal(ends("month", "2026-12-23", "2026-03"), "12 2025-04 2026-03");
  assert.equal(ends("quarter", "2026-10-05"), "12 2025-11 2026-10");
  assert.equal(ends("year", "2026-03-05"), "12 2026-01 2026-12");
});

test("deux animaux vus le même jour ne font qu'une visite", () => {
  const day = (date: string) => new Date(`${date}T00:00:00Z`);
  assert.equal(averageGapDays([[day("2026-01-01"), day("2026-01-01"), day("2026-03-02")]]), 60);
  assert.equal(averageGapDays([[day("2026-01-01"), day("2026-01-01")]]), null);
  assert.equal(averageGapDays([[day("2026-01-01"), day("2026-01-11")], [day("2026-01-31"), day("2026-01-01")]]), 20);
  assert.equal(averageGapDays([]), null);
});

test("un délai s'arrondit comme on le dirait", () => {
  assert.deepEqual([1, 12, 21, 150, 420].map(delayWords), ["1 jour", "12 jours", "3 semaines", "5 mois", "14 mois"]);
});

test("l'échelle s'arrête sur un chiffre rond, sa moitié aussi", () => {
  assert.deepEqual([1, 3, 9, 13, 41, 4560].map(niceMax), [2, 4, 10, 20, 50, 5000]);
});
