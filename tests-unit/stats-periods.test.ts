import assert from "node:assert/strict";
import { test } from "node:test";
import { ageBucket, previousRange, resolveRange } from "../src/lib/stats-periods";

const filters = (period: string, startDate = "", endDate = "") => ({ period, startDate, endDate }) as Parameters<typeof resolveRange>[0];
const days = ({ from, to }: { from: Date; to: Date }) => `${from.toISOString().slice(0, 10)} ${to.toISOString().slice(0, 10)}`;
function previous(period: string, today: string, startDate = "", endDate = "") {
  const now = new Date(`${today}T10:00:00Z`);
  const range = previousRange(filters(period).period, resolveRange(filters(period, startDate, endDate), now), now);
  return `${days(range)}${range.partial ? " en cours" : ""}`;
}

test("le mois en cours se compare à la même date du mois d'avant", () => {
  assert.equal(previous("current", "2026-12-22"), "2026-11-01 2026-11-23 en cours");
  assert.equal(previous("current", "2026-12-31"), "2026-11-01 2026-12-01");
  // Le 30 février n'existe pas : février entier, sans mordre sur mars.
  assert.equal(previous("current", "2026-03-30"), "2026-02-01 2026-03-01 en cours");
});

test("les autres périodes gardent leur durée", () => {
  assert.equal(previous("previous", "2026-12-22"), "2026-10-01 2026-11-01");
  assert.equal(previous("3months", "2026-12-22"), "2026-07-01 2026-09-23 en cours");
  assert.equal(previous("year", "2026-06-10"), "2025-01-01 2025-06-11 en cours");
  assert.equal(previous("previousYear", "2026-12-22"), "2024-01-01 2025-01-01");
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
