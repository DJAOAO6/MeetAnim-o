import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Appointment } from "../src/data/appointments";
import { dayLabel, durationLabel, isHistory, listGroups, matchesView, pendingRequests } from "../src/components/appointments/manager-view";

const TODAY = "2026-12-15";

function appointment(change: Partial<Appointment>): Appointment {
  return {
    id: Math.random().toString(36).slice(2),
    date: TODAY,
    start: "10:00",
    duration: 60,
    clientName: "Simone Paul",
    animalName: "Élodie",
    serviceName: "Ostéopathie canine",
    mode: "cabinet",
    location: "Cabinet",
    price: 60,
    status: "confirmed",
    notes: "",
    ...change,
  };
}

test("À traiter : toutes les demandes, même passées ou lointaines ; celles qui expirent d'abord", () => {
  const past = appointment({ id: "past", status: "pending", date: "2026-12-01" });
  const far = appointment({ id: "far", status: "pending", date: "2027-01-20" });
  const expiring = appointment({
    id: "expiring",
    status: "pending",
    date: "2027-01-10",
    expiresAt: "2026-12-15T20:00:00.000Z",
    slotOptions: [{ id: "a", date: "2027-01-10", start: "10:00", rank: 1 }, { id: "b", date: "2027-01-11", start: "10:00", rank: 2 }],
  });
  const confirmed = appointment({ id: "confirmed" });
  const ids = pendingRequests([far, confirmed, past, expiring], { place: "all", search: "" }).map((item) => item.id);
  assert.deepEqual(ids, ["expiring", "past", "far"]);
});

test("recherche « Client ou animal » sans accents ni casse, et filtre de lieu", () => {
  const item = appointment({ animalName: "Élodie", clientName: "Simone Paul", mode: "home" });
  assert.ok(matchesView(item, { place: "all", search: "elodie" }));
  assert.ok(matchesView(item, { place: "home", search: "SIMONE" }));
  assert.ok(!matchesView(item, { place: "cabinet", search: "" }));
  assert.ok(!matchesView(item, { place: "all", search: "macaire" }));
});

test("À venir : confirmés à partir d'aujourd'hui, jours puis heures croissants ; pas de demandes", () => {
  const items = [
    appointment({ id: "tomorrow-late", date: "2026-12-16", start: "15:00" }),
    appointment({ id: "tomorrow-early", date: "2026-12-16", start: "11:00" }),
    appointment({ id: "today", date: TODAY, start: "16:00" }),
    appointment({ id: "yesterday", date: "2026-12-14" }),
    appointment({ id: "request", status: "pending", date: "2026-12-17" }),
    appointment({ id: "cancelled", status: "cancelled", date: "2026-12-18" }),
  ];
  const groups = listGroups(items, { tab: "upcoming", place: "all", search: "" }, TODAY);
  assert.deepEqual(groups.map((group) => group.appointments.map((item) => item.id)), [["today"], ["tomorrow-early", "tomorrow-late"]]);
});

test("Historique : passés, terminés et annulés, jours décroissants, heures croissantes ; jamais de demande", () => {
  const items = [
    appointment({ id: "old-late", date: "2026-12-11", start: "14:00", status: "cancelled" }),
    appointment({ id: "old-early", date: "2026-12-11", start: "09:00", status: "completed" }),
    appointment({ id: "recent", date: "2026-12-14", status: "completed" }),
    appointment({ id: "future-cancelled", date: "2026-12-20", status: "cancelled" }),
    appointment({ id: "old-request", date: "2026-12-01", status: "pending" }),
  ];
  const groups = listGroups(items, { tab: "history", place: "all", search: "" }, TODAY);
  assert.deepEqual(groups.map((group) => group.dateId), ["2026-12-20", "2026-12-14", "2026-12-11"]);
  assert.deepEqual(groups[2].appointments.map((item) => item.id), ["old-early", "old-late"]);
  assert.equal(isHistory(items[4], TODAY), false);
});

test("titres de jour : Aujourd’hui, Demain, puis le jour ; l'année si elle change", () => {
  assert.equal(dayLabel("2026-12-15", TODAY), "Aujourd’hui, mardi 15 décembre");
  assert.equal(dayLabel("2026-12-16", TODAY), "Demain, mercredi 16 décembre");
  assert.equal(dayLabel("2026-12-17", TODAY), "Jeudi 17 décembre");
  assert.equal(dayLabel("2027-01-07", TODAY), "Jeudi 7 janvier 2027");
});

test("durées : « 45 min », « 1 h », « 1 h 30 »", () => {
  assert.equal(durationLabel(45), "45 min");
  assert.equal(durationLabel(60), "1 h");
  assert.equal(durationLabel(90), "1 h 30");
});
