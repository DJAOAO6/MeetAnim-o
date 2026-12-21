import { expect, test } from "../helpers/test";
import { neon } from "../helpers/sql";
import { config } from "dotenv";
import { BASE_URL } from "../helpers/base-url";
import { actionIdsIn } from "../helpers/action-ids";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);
const BASE = BASE_URL;

/**
 * Secteurs d'intervention : un secteur exclusif est imposé par le serveur.
 *
 * Une intervention exclusive autour de Caen, un soir où le cabinet n'ouvre
 * jamais (20 h – 22 h), dans dix jours. Appels directs des actions, comme
 * un visiteur qui trafiquerait la page. Tout ce qui est créé porte le
 * marqueur SECT-EXCL et est supprimé à la fin.
 */

const ORG = "org-1002-pattes";
const MARKER = "SECTEXCL";
const CAEN = { lat: 49.1829, lng: -0.3707 };
const ROUEN = { lat: 49.4431, lng: 1.0993 };
const weekdays = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

let slug = "";
let original: { modules: string[]; homeAvailable: boolean; practiceMode: string };
const day = new Date();
day.setDate(day.getDate() + 10);
const dateId = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;

async function actionIds(path: string): Promise<Record<string, string>> {
  const html = await (await fetch(`${BASE}${path}`)).text();
  const ids: Record<string, string> = {};
  for (const chunk of [...new Set(html.match(/\/_next\/static\/[^"'\s]+\.js/g) ?? [])]) {
    const js = await (await fetch(`${BASE}${chunk}`)).text();
    Object.assign(ids, actionIdsIn(js));
  }
  return ids;
}

async function callAction<T>(id: string, args: unknown[], path: string): Promise<T | undefined> {
  const response = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Next-Action": id, "Content-Type": "text/plain;charset=UTF-8", Accept: "text/x-component", Origin: BASE },
    body: JSON.stringify(args),
  });
  let value: unknown;
  for (const line of (await response.text()).split("\n")) {
    const m = /^1:(\{.*\}|\[.*\])$/.exec(line);
    if (m) { try { value = JSON.parse(m[1]); } catch { /* flux partiel */ } }
  }
  return value as T | undefined;
}

type Schedule = { dates: { id: string; slots: string[]; nearby?: true }[] };

async function cleanup() {
  await sql`DELETE FROM "Appointment" WHERE "clientName" LIKE ${`%${MARKER}%`}`;
  await sql`DELETE FROM "Animal" WHERE name LIKE ${`%${MARKER}%`}`;
  await sql`DELETE FROM "Client" WHERE "lastName" LIKE ${`%${MARKER}%`}`;
  await sql`DELETE FROM "Tour" WHERE name LIKE ${`%${MARKER}%`}`;
  await sql`DELETE FROM "Zone" WHERE name LIKE ${`%${MARKER}%`}`;
  await sql`DELETE FROM "RateLimitEvent" WHERE key LIKE 'public-booking:%'`;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await cleanup();
  const [profile] = await sql`SELECT slug, "homeAvailable", "practiceMode" FROM "BusinessProfile" WHERE "organizationId" = ${ORG}`;
  const [organization] = await sql`SELECT modules FROM "Organization" WHERE id = ${ORG}`;
  slug = profile.slug;
  original = { modules: organization.modules, homeAvailable: profile.homeAvailable, practiceMode: profile.practiceMode };
  await sql`UPDATE "Organization" SET modules = array_append(array_remove(modules, 'TOURS'), 'TOURS') WHERE id = ${ORG}`;
  await sql`UPDATE "BusinessProfile" SET "homeAvailable" = true, "practiceMode" = 'BOTH' WHERE "organizationId" = ${ORG}`;
  const zoneId = `zone-${MARKER}`;
  await sql`INSERT INTO "Zone" (id, name, "centerLabel", "centerLatitude", "centerLongitude", "radiusKm", kind, "organizationId")
    VALUES (${zoneId}, ${`Caen ${MARKER}`}, 'Caen', ${CAEN.lat}, ${CAEN.lng}, 15, 'RADIUS', ${ORG})`;
  const perimeter = { kind: "RADIUS", label: "Caen", center: CAEN, radiusKm: 15 };
  await sql`INSERT INTO "Tour" (id, name, recurrence, day, "dateId", "dateLabel", "startTime", "endTime", "zoneId", published, policy, "perimeterSnapshot", "zoneVersion", "organizationId")
    VALUES (${`tour-${MARKER}`}, ${`Caen ${MARKER}`}, 'Une seule fois', ${weekdays[day.getDay()]}, ${dateId}, ${dateId}, '20:00', '22:00', ${zoneId}, true, 'EXCLUSIVE', ${JSON.stringify(perimeter)}::jsonb, 1, ${ORG})`;
});

test.afterAll(async () => {
  await cleanup();
  if (original) {
    await sql`UPDATE "Organization" SET modules = ${original.modules} WHERE id = ${ORG}`;
    await sql`UPDATE "BusinessProfile" SET "homeAvailable" = ${original.homeAvailable}, "practiceMode" = ${original.practiceMode}::"PracticeMode" WHERE "organizationId" = ${ORG}`;
  }
});

async function homeService() {
  const [service] = await sql`SELECT id, duration FROM "Service" WHERE "organizationId" = ${ORG} AND active = true AND "homeEnabled" = true AND duration <= 120 ORDER BY "createdAt" LIMIT 1`;
  return service as { id: string; duration: number };
}

test("la plage exclusive n'est proposée qu'à une adresse du secteur, marquée « près de chez vous »", async () => {
  const ids = await actionIds(`/reserver/${slug}`);
  const service = await homeService();
  const inside = await callAction<Schedule>(ids.getPublicScheduleAction, [slug, "home", service.duration, CAEN], `/reserver/${slug}`);
  const outside = await callAction<Schedule>(ids.getPublicScheduleAction, [slug, "home", service.duration, ROUEN], `/reserver/${slug}`);
  const anonymous = await callAction<Schedule>(ids.getPublicScheduleAction, [slug, "home", service.duration], `/reserver/${slug}`);

  const insideDay = inside?.dates.find((item) => item.id === dateId);
  expect(insideDay?.slots, "adresse à Caen : le soir est proposé").toContain("20:00");
  expect(insideDay?.nearby, "et la date est signalée près de chez le visiteur").toBe(true);
  expect(outside?.dates.find((item) => item.id === dateId)?.slots ?? [], "adresse à Rouen : rien le soir").not.toContain("20:00");
  expect(anonymous?.dates.find((item) => item.id === dateId)?.slots ?? [], "sans adresse : rien le soir").not.toContain("20:00");
});

test("une réservation envoyée directement hors secteur, coordonnées falsifiées, est refusée", async () => {
  const ids = await actionIds(`/reserver/${slug}`);
  const service = await homeService();
  const result = await callAction<{ ok: boolean; error?: string }>(ids.submitPublicBookingAction, [slug, {
    serviceId: service.id, date: dateId, start: "20:00", mode: "home",
    // Adresse rouennaise, mais position trafiquée au centre de Caen.
    location: "1 place du Vieux-Marché, 76000 Rouen", postalCode: "76000", city: "Rouen", latitude: CAEN.lat, longitude: CAEN.lng,
    notes: `Note ${MARKER}`, clientName: `Client ${MARKER}`, animalName: `Rex${MARKER}`, bookingStartedAt: Date.now() - 20_000,
    ownerFirstName: "Audit", ownerLastName: MARKER, ownerPhone: "0199007777", ownerEmail: "sect-excl@example.fr", animalSpecies: "Chien",
  }], `/reserver/${slug}`);

  expect(result?.ok, "la demande doit être refusée").toBe(false);
  expect(result?.error ?? "").toMatch(/secteur précis/);
  const [count] = await sql`SELECT count(*)::int AS n FROM "Appointment" WHERE "clientName" LIKE ${`%${MARKER}%`}`;
  expect(count.n, "aucun rendez-vous créé").toBe(0);
});
