import assert from "node:assert/strict";
import { test } from "node:test";
import { renewedExpiry } from "../src/lib/auth/session-renewal";

const DAY = 24 * 60 * 60 * 1000;
const start = new Date("2026-12-01T08:00:00Z");
const day = (count: number) => new Date(start.getTime() + count * DAY);
const session = (expires: Date, impersonatorId: string | null = null) => ({ createdAt: start, expiresAt: expires, impersonatorId });

test("utilisée le lendemain : sept jours de plus à partir de la visite", () => {
  assert.deepEqual(renewedExpiry(session(day(7)), false, day(1)), day(8));
});

test("pas deux fois le même jour", () => {
  assert.equal(renewedExpiry(session(day(8)), false, day(1.5)), null);
});

test("jamais au-delà de trente jours après la connexion", () => {
  assert.deepEqual(renewedExpiry(session(day(29.5)), false, day(23.5)), day(30));
  assert.equal(renewedExpiry(session(day(30)), false, day(29)), null);
});

test("utilisée tous les jours, elle s'arrête exactement à trente jours", () => {
  let expires = day(7);
  let visit = 1;
  while (day(visit) < expires) { expires = renewedExpiry(session(expires), false, day(visit)) ?? expires; visit += 1; }
  assert.deepEqual(expires, day(30));
});

test("terminée, d'assistance ou de plateforme : jamais prolongée", () => {
  assert.equal(renewedExpiry(session(day(7)), false, day(7)), null);
  assert.equal(renewedExpiry(session(day(7), "plateforme"), false, day(3)), null);
  assert.equal(renewedExpiry(session(day(7)), true, day(3)), null);
});
