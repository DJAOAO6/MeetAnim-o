import assert from "node:assert/strict";
import { test } from "node:test";
import type { Appointment } from "@/data/appointments";
import type { AvailabilitySettings } from "@/data/settings";
import type { Tour } from "@/data/tours";
import { getDayAgenda } from "@/lib/agenda-aggregation";

const MONDAY = new Date(2026, 9, 5, 12);
const settings = { days: [], travelBuffer: 0, breakAfterAppointment: 0, closures: [], openings: [], vacations: [], defaultAppointmentDuration: 60, slotInterval: 30 } as unknown as AvailabilitySettings;
const appointment = (status: string) => ({ id: status, date: "2026-10-05", start: "10:00", duration: 60, status, mode: "cabinet", animalName: "Moka", clientName: "Julie", location: "Cabinet" }) as unknown as Appointment;
const tour = { id: "t", status: "Active", date: "2026-10-05", startTime: "09:00", name: "Rouen", appointmentCount: 0 } as unknown as Tour;

test("jour fermé : un rendez-vous posé quand même reste visible, pas l'intervention ni l'annulé", () => {
  const day = getDayAgenda(MONDAY, [appointment("confirmed"), appointment("cancelled")], [tour], settings);
  assert.equal(day.isClosed, true);
  assert.equal(day.count, 1);
  assert.deepEqual(day.items.map((item) => item.id), ["confirmed"]);
});

test("jour fermé sans rendez-vous : toujours vide", () => {
  assert.deepEqual(getDayAgenda(MONDAY, [], [tour], settings), { items: [], count: 0, isClosed: true });
});
