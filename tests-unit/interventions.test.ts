import assert from "node:assert/strict";
import { test } from "node:test";
import { destinationPoint } from "../src/lib/geo";
import {
  applyInterventions,
  interventionForSlot,
  interventionOccursOn,
  interventionsClash, visitInIntervention,
  perimeterProblem,
  pointInPerimeter,
  type PlannedIntervention,
  type SectorPerimeter,
} from "../src/lib/interventions";

const yvetot = { lat: 49.6175, lng: 0.7536 };
const radius15: SectorPerimeter = { kind: "RADIUS", label: "Yvetot", center: yvetot, radiusKm: 15 };
// Carré d'environ 2 km autour de Yvetot, pour tester un contour.
const square: SectorPerimeter = {
  kind: "COMMUNE", label: "Yvetot", code: "76758", center: yvetot,
  geometry: { type: "Polygon", coordinates: [[[0.74, 49.61], [0.77, 49.61], [0.77, 49.63], [0.74, 49.63], [0.74, 49.61]]] },
};

const intervention = (overrides: Partial<PlannedIntervention> = {}): PlannedIntervention => ({
  id: "i1", name: "Yvetot et alentours", recurrence: "Une seule fois", day: "Jeudi", dateId: "2027-01-14",
  recurrenceUntil: null, skippedDates: [], start: "09:00", end: "17:00", policy: "PRIORITY", published: true, perimeter: radius15,
  ...overrides,
});

const h = (time: string) => { const [hh, mm] = time.split(":").map(Number); return hh * 60 + mm; };

test("rayon : dedans, dehors, et exactement sur la limite", () => {
  assert.equal(pointInPerimeter(destinationPoint(yvetot, 14.9, 90), radius15), true);
  assert.equal(pointInPerimeter(destinationPoint(yvetot, 15.1, 90), radius15), false);
  assert.equal(pointInPerimeter(destinationPoint(yvetot, 15, 0), radius15), true, "sur le cercle = dedans");
  assert.equal(pointInPerimeter(null, radius15), false, "adresse inconnue = dehors");
});

test("contour administratif : dedans et dehors", () => {
  assert.equal(pointInPerimeter({ lat: 49.62, lng: 0.75 }, square), true);
  assert.equal(pointInPerimeter({ lat: 49.62, lng: 0.80 }, square), false);
});

test("périmètre : rayon hors limites et contour absent refusés", () => {
  assert.match(perimeterProblem({ ...radius15, radiusKm: 0 }) ?? "", /rayon/);
  assert.match(perimeterProblem({ ...radius15, radiusKm: 500 }) ?? "", /rayon/);
  assert.equal(perimeterProblem(radius15), null);
  assert.match(perimeterProblem({ ...square, geometry: { type: "Polygon", coordinates: [] } }) ?? "", /rayon à la place/);
});

test("occurrences : récurrence bornée et occurrence retirée", () => {
  const weekly = intervention({ recurrence: "Toutes les semaines", recurrenceUntil: "2027-01-28", skippedDates: ["2027-01-21"] });
  assert.equal(interventionOccursOn(weekly, "2027-01-14", "Jeudi"), true);
  assert.equal(interventionOccursOn(weekly, "2027-01-21", "Jeudi"), false, "occurrence retirée");
  assert.equal(interventionOccursOn(weekly, "2027-01-28", "Jeudi"), true);
  assert.equal(interventionOccursOn(weekly, "2027-02-04", "Jeudi"), false, "après la fin de récurrence");
});

const base = { intervals: { cabinet: [[h("09:00"), h("18:00")]] as [number, number][], home: [] as [number, number][] }, homeClosures: [] as [number, number][], dateId: "2027-01-14", weekday: "Jeudi" };

test("une intervention publiée ouvre le domicile et ferme le cabinet sur sa plage", () => {
  const result = applyInterventions({ ...base, interventions: [intervention({ start: "13:00", end: "17:00" })], address: null });
  assert.deepEqual(result.intervals.home, [[h("13:00"), h("17:00")]]);
  assert.deepEqual(result.intervals.cabinet, [[h("09:00"), h("13:00")], [h("17:00"), h("18:00")]]);
});

test("non publiée : rien ne change", () => {
  const result = applyInterventions({ ...base, interventions: [intervention({ published: false })], address: yvetot });
  assert.deepEqual(result.intervals, base.intervals);
  assert.equal(result.nearby.length, 0);
});

test("une fermeture l'emporte sur l'intervention", () => {
  const result = applyInterventions({ ...base, homeClosures: [[h("12:00"), h("14:00")]], interventions: [intervention()], address: yvetot });
  assert.deepEqual(result.intervals.home, [[h("09:00"), h("12:00")], [h("14:00"), h("17:00")]]);
});

test("exclusive : proposée dans le secteur, retirée dehors ou sans adresse", () => {
  const exclusive = [intervention({ policy: "EXCLUSIVE" })];
  assert.deepEqual(applyInterventions({ ...base, interventions: exclusive, address: yvetot }).intervals.home, [[h("09:00"), h("17:00")]]);
  assert.deepEqual(applyInterventions({ ...base, interventions: exclusive, address: destinationPoint(yvetot, 40, 0) }).intervals.home, []);
  assert.deepEqual(applyInterventions({ ...base, interventions: exclusive, address: null }).intervals.home, []);
});

test("prioritaire : ouverte à tous, signalée « près de chez vous » seulement dans le secteur", () => {
  const priority = [intervention()];
  const inside = applyInterventions({ ...base, interventions: priority, address: yvetot });
  const outside = applyInterventions({ ...base, interventions: priority, address: destinationPoint(yvetot, 40, 0) });
  assert.equal(inside.nearby.length, 1);
  assert.equal(outside.nearby.length, 0);
  assert.deepEqual(outside.intervals.home, [[h("09:00"), h("17:00")]]);
});

test("deux secteurs le même jour : chacun sa plage, rattachement au bon", () => {
  const rouen = { lat: 49.4431, lng: 1.0993 };
  const morning = intervention({ id: "rouen", start: "08:30", end: "12:00", perimeter: { kind: "RADIUS", label: "Rouen", center: rouen, radiusKm: 10 } });
  const afternoon = intervention({ id: "yvetot", start: "13:30", end: "17:30" });
  const all = [morning, afternoon];
  assert.equal(interventionForSlot(all, "2027-01-14", "Jeudi", h("09:00"), 60, rouen)?.id, "rouen");
  assert.equal(interventionForSlot(all, "2027-01-14", "Jeudi", h("14:00"), 60, yvetot)?.id, "yvetot");
  assert.equal(interventionForSlot(all, "2027-01-14", "Jeudi", h("11:30"), 60, rouen), null, "le créneau déborde de la plage");
});

test("secteurs qui se recouvrent sur la même adresse : pas de choix arbitraire", () => {
  const twin = [intervention({ id: "a" }), intervention({ id: "b" })];
  assert.equal(interventionForSlot(twin, "2027-01-14", "Jeudi", h("10:00"), 60, yvetot), null);
});

test("chevauchement et marge insuffisante entre deux secteurs", () => {
  assert.equal(interventionsClash({ start: "08:30", end: "12:00" }, { start: "11:30", end: "17:00" }, 30), "overlap");
  assert.equal(interventionsClash({ start: "08:30", end: "12:00" }, { start: "12:15", end: "17:00" }, 30), "tight");
  assert.equal(interventionsClash({ start: "13:30", end: "17:30" }, { start: "08:30", end: "12:00" }, 30), null);
});

test("rendez-vous saisi à la main : dans la plage et dans le secteur, sinon rien", () => {
  const visit = intervention({ start: "09:00", end: "17:00" });
  assert.equal(visitInIntervention(visit, "09:00", yvetot), true);
  assert.equal(visitInIntervention(visit, "16:30", yvetot), true, "commencé dans la plage, même s'il la dépasse");
  assert.equal(visitInIntervention(visit, "17:00", yvetot), false);
  assert.equal(visitInIntervention(visit, "10:00", destinationPoint(yvetot, 40, 0)), false);
  assert.equal(visitInIntervention(visit, "10:00", null), false, "sans adresse localisée, on ne devine pas");
});
