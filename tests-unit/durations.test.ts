import { test } from "node:test";
import assert from "node:assert/strict";
import { APPOINTMENT_DURATION_PRESETS, durationOptions, isAppointmentDuration } from "../src/data/durations";

test("liste commune des durées : 50 min comprise, dans l'ordre", () => {
  assert.deepEqual([...APPOINTMENT_DURATION_PRESETS], [30, 45, 50, 60, 75, 90, 120]);
});

test("durationOptions : valeur présente, absente, ordre", () => {
  assert.deepEqual(durationOptions(50), [30, 45, 50, 60, 75, 90, 120]);
  assert.deepEqual(durationOptions(40), [30, 40, 45, 50, 60, 75, 90, 120]);
  assert.deepEqual(durationOptions(15), [15, 30, 45, 50, 60, 75, 90, 120]);
  assert.deepEqual(durationOptions(180), [30, 45, 50, 60, 75, 90, 120, 180]);
  assert.deepEqual(durationOptions(null), [30, 45, 50, 60, 75, 90, 120]);
  assert.deepEqual(durationOptions(0), [30, 45, 50, 60, 75, 90, 120]);
});

test("une durée tapée librement : de 5 à 480 minutes, entière", () => {
  for (const minutes of [5, 47, 480]) assert.equal(isAppointmentDuration(minutes), true);
  for (const minutes of [0, 4, 481, 45.5, Number.NaN, -30]) assert.equal(isAppointmentDuration(minutes), false);
});
