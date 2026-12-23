import { config } from "dotenv";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Secteurs d'intervention (refonte des Tournées, décembre 2026) : la page,
 * la fenêtre « Planifier », le bandeau de l'agenda et l'adresse demandée
 * avant la date sur la page de réservation.
 *
 * Un secteur de 15 km autour de Caen et une intervention prioritaire le
 * soir (20 h – 22 h) dans dix jours, semés en base. Tout porte le marqueur
 * SECTUI et disparaît à la fin.
 */

const ORG = "org-1002-pattes";
const MARKER = "SECTUI";
const EMAIL = "praticien-test@pf-osteo-animale.fr";
const PASSWORD = "Praticien-Test-2026!";
const CAEN = { lat: 49.1829, lng: -0.3707 };
const CAEN_ADDRESS = { id: "14118_test", label: "1 Rue Écuyère 14000 Caen", houseNumber: "1", street: "Rue Écuyère", postcode: "14000", city: "Caen", citycode: "14118", latitude: 49.1829, longitude: -0.3707 };
const weekdays = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

function inDays(days: number): { id: string; weekday: string } {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return { id: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`, weekday: weekdays[date.getDay()] };
}

const seeded = inDays(10);
const planned = inDays(12);
const SECTOR = `Caen ${MARKER}`;
let slug = "";
let original: { modules: string[]; homeAvailable: boolean; practiceMode: string; permissions: string[] };

async function cleanup() {
  await sql`DELETE FROM "Appointment" WHERE "clientName" LIKE ${`%${MARKER}%`}`;
  await sql`DELETE FROM "Tour" WHERE name LIKE ${`%${MARKER}%`}`;
  await sql`DELETE FROM "Zone" WHERE name LIKE ${`%${MARKER}%`}`;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await cleanup();
  const [profile] = await sql`SELECT slug, "homeAvailable", "practiceMode" FROM "BusinessProfile" WHERE "organizationId" = ${ORG}`;
  const [organization] = await sql`SELECT modules FROM "Organization" WHERE id = ${ORG}`;
  const [user] = await sql`SELECT permissions FROM "User" WHERE email = ${EMAIL}`;
  slug = profile.slug;
  original = { modules: organization.modules, homeAvailable: profile.homeAvailable, practiceMode: profile.practiceMode, permissions: user.permissions };
  await sql`UPDATE "Organization" SET modules = array_append(array_remove(modules, 'TOURS'), 'TOURS') WHERE id = ${ORG}`;
  await sql`UPDATE "BusinessProfile" SET "homeAvailable" = true, "practiceMode" = 'BOTH' WHERE "organizationId" = ${ORG}`;
  await sql`UPDATE "User" SET permissions = array_append(array_remove(permissions, 'MANAGE_PUBLIC_SETTINGS'), 'MANAGE_PUBLIC_SETTINGS') WHERE email = ${EMAIL}`;
  const zoneId = `zone-${MARKER}`;
  await sql`INSERT INTO "Zone" (id, name, "centerLabel", "centerLatitude", "centerLongitude", "radiusKm", kind, "organizationId")
    VALUES (${zoneId}, ${SECTOR}, 'Caen', ${CAEN.lat}, ${CAEN.lng}, 15, 'RADIUS', ${ORG})`;
  const perimeter = { kind: "RADIUS", label: "Caen", center: CAEN, radiusKm: 15 };
  await sql`INSERT INTO "Tour" (id, name, recurrence, day, "dateId", "dateLabel", "startTime", "endTime", "zoneId", published, policy, "perimeterSnapshot", "zoneVersion", "organizationId")
    VALUES (${`tour-${MARKER}`}, ${SECTOR}, 'Une seule fois', ${seeded.weekday}, ${seeded.id}, ${seeded.id}, '20:00', '22:00', ${zoneId}, true, 'PRIORITY', ${JSON.stringify(perimeter)}::jsonb, 1, ${ORG})`;
});

test.afterAll(async () => {
  await cleanup();
  if (original) {
    await sql`UPDATE "Organization" SET modules = ${original.modules} WHERE id = ${ORG}`;
    await sql`UPDATE "BusinessProfile" SET "homeAvailable" = ${original.homeAvailable}, "practiceMode" = ${original.practiceMode}::"PracticeMode" WHERE "organizationId" = ${ORG}`;
    await sql`UPDATE "User" SET permissions = ${original.permissions} WHERE email = ${EMAIL}`;
  }
});

async function login(page: Page) {
  await sql`DELETE FROM "RateLimitEvent" WHERE key LIKE 'login:%'`;
  await page.goto("/login");
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard**", { timeout: 15000 });
}

test("la page liste l'intervention, sa fiche, et le secteur dans « Mes secteurs »", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/secteurs");
  await expect(page.getByRole("heading", { level: 1, name: "Secteurs d’intervention" })).toBeVisible();

  const row = page.getByRole("button", { name: new RegExp(SECTOR) }).first();
  await expect(row).toContainText("20h00 – 22h00 · Rayon de 15 km");
  await expect(row).toContainText("Prioritaire");
  await row.click();
  const card = page.getByTestId("intervention-card");
  await expect(card).toContainText(SECTOR);
  await expect(card.getByRole("link", { name: "Voir l’agenda" })).toHaveAttribute("href", `/dashboard/agenda?date=${seeded.id}`);

  // Retirer de la réservation en ligne, puis republier.
  await card.getByRole("button", { name: "Autres actions" }).click();
  await page.getByRole("menuitem", { name: "Retirer de la réservation en ligne" }).click();
  await expect(row).toContainText("Non publiée");
  await card.getByRole("button", { name: "Autres actions" }).click();
  await page.getByRole("menuitem", { name: "Publier" }).click();
  await expect(row).not.toContainText("Non publiée");

  await page.getByRole("tab", { name: /Mes secteurs/ }).click();
  await expect(page.getByText(SECTOR, { exact: true }).first()).toBeVisible();
  // Le secteur choisi s'ouvre sur place, avec « Programmer ici ».
  await page.getByRole("button", { name: new RegExp(`^${SECTOR}`) }).click();
  await expect(page.getByRole("button", { name: "Programmer ici" }).first()).toBeVisible();
});

test("la fiche s'ouvre dans la liste, à côté de la carte, et se referme sur la ligne", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto("/dashboard/secteurs");
  const list = page.getByRole("complementary", { name: "Interventions" });
  const row = list.getByRole("button", { name: new RegExp(SECTOR) }).first();
  const card = page.getByTestId("intervention-card");

  await expect(card).toHaveCount(0);
  await row.click();
  await expect(list.getByTestId("intervention-card")).toBeVisible();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await row.click();
  await expect(card).toHaveCount(0);
});

test("une intervention répétée tient sur une seule fiche, et ses actions suivent la date choisie", async ({ page }) => {
  const name = `Bayeux répété ${MARKER}`;
  const perimeter = { kind: "RADIUS", label: "Caen", center: CAEN, radiusKm: 15 };
  await sql`INSERT INTO "Tour" (id, name, recurrence, day, "dateId", "dateLabel", "startTime", "endTime", "zoneId", published, policy, "perimeterSnapshot", "zoneVersion", "organizationId")
    VALUES (${`tour-${MARKER}-repete`}, ${name}, 'Toutes les semaines', ${seeded.weekday}, ${seeded.id}, ${seeded.id}, '18:00', '19:00', ${`zone-${MARKER}`}, true, 'EXCLUSIVE', ${JSON.stringify(perimeter)}::jsonb, 1, ${ORG})`;
  try {
    await login(page);
    await page.goto("/dashboard/secteurs");
    const row = page.getByRole("complementary", { name: "Interventions" }).getByRole("button", { name: new RegExp(name) });
    await expect(row, "une fiche, pas une par semaine").toHaveCount(1);
    await expect(row).toContainText(`Tous les ${seeded.weekday.toLowerCase()}s · 8 dates`);
    await expect(row).toContainText("Secteur exclusif");
    await row.click();
    const card = page.getByTestId("intervention-card");
    const dates = card.locator("button[aria-pressed]");
    await expect(dates).toHaveCount(5);
    await card.getByRole("button", { name: "+ 3 dates" }).click();
    await expect(dates).toHaveCount(8);

    // Choisir la deuxième date : l'agenda et « Retirer cette date » la suivent.
    const second = inDays(17).id;
    await dates.nth(1).click();
    await expect(card.getByRole("link", { name: "Voir l’agenda" })).toHaveAttribute("href", `/dashboard/agenda?date=${second}`);
    await card.getByRole("button", { name: "Autres actions" }).click();
    await page.getByRole("menuitem", { name: "Retirer cette date" }).click();
    await page.getByRole("dialog", { name: "Retirer cette date ?" }).getByRole("button", { name: "Retirer la date" }).click();
    await expect(row).toContainText("7 dates");
    await expect(card, "la fiche reste ouverte").toBeVisible();
    const [saved] = await sql`SELECT "skippedDates" FROM "Tour" WHERE id = ${`tour-${MARKER}-repete`}`;
    expect(saved.skippedDates).toEqual([second]);
  } finally {
    await sql`DELETE FROM "Tour" WHERE id = ${`tour-${MARKER}-repete`}`;
  }
});

test("à l'ouverture, la carte montre tous les secteurs, même aux limites d'une commune", async ({ page }) => {
  const territory = `Bayeux ${MARKER}`;
  const geometry = { type: "Polygon", coordinates: [[[-0.75, 49.25], [-0.65, 49.25], [-0.65, 49.3], [-0.75, 49.3], [-0.75, 49.25]]] };
  await sql`INSERT INTO "Zone" (id, name, "centerLabel", "centerLatitude", "centerLongitude", kind, "officialCode", geometry, "organizationId")
    VALUES (${`zone-${MARKER}-commune`}, ${territory}, 'Bayeux', 49.2764, -0.7028, 'COMMUNE', '14047', ${JSON.stringify(geometry)}::jsonb, ${ORG})`;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto("/dashboard/secteurs");
    const map = page.locator(".leaflet-container");
    const frame = (await map.boundingBox())!;
    for (const name of [SECTOR, territory]) {
      const label = map.locator(".map-zone-label").filter({ hasText: name });
      await expect(label).toBeVisible();
      await expect(async () => {
        const box = (await label.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(frame.x);
        expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
        expect(box.y).toBeGreaterThanOrEqual(frame.y);
        expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
      }).toPass({ timeout: 8000 });
    }
    await expect(map.locator("path.map-zone"), "un tracé par secteur").toHaveCount(await map.locator(".map-zone-label").count());
  } finally {
    await sql`DELETE FROM "Zone" WHERE id = ${`zone-${MARKER}-commune`}`;
  }
});

test("un rendez-vous à domicile saisi à la main prend la couleur du secteur, pas les autres", async ({ page }) => {
  const visits = [
    { name: "Dedans", start: "20:00", at: CAEN },
    { name: "Loin", start: "20:45", at: { lat: 48.8566, lng: 2.3522 } },
    { name: "Avant", start: "18:00", at: CAEN },
  ];
  for (const visit of visits) {
    await sql`INSERT INTO "Appointment" (id, "organizationId", "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, latitude, longitude, "createdAt", "updatedAt")
      VALUES (${`rdv-${MARKER}-${visit.name}`}, ${ORG}, ${`Client ${MARKER}`}, ${visit.name}, 'Séance', ${seeded.id}::date, ${visit.start}, 30, 'DOMICILE', '1 rue Test', 60, 'CONFIRMED', '', ${visit.at.lat}, ${visit.at.lng}, now(), now())`;
  }
  await login(page);
  await page.goto(`/dashboard/agenda?date=${seeded.id}`);
  const event = (name: string) => page.locator("[data-testid='agenda-event']").filter({ hasText: name }).filter({ visible: true }).first();
  await expect(event("Dedans")).toHaveClass(/bg-place-sector-solid/);
  await expect(event("Loin")).toHaveClass(/bg-place-home-solid/);
  await expect(event("Avant")).toHaveClass(/bg-place-home-solid/);
});

test("planifier une intervention dans un secteur enregistré", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/secteurs");
  await page.getByRole("button", { name: "Planifier une intervention" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Planifier une intervention" });
  await dialog.getByLabel("Secteur", { exact: true }).selectOption({ label: SECTOR });
  await dialog.getByLabel("Le", { exact: true }).fill(planned.id);
  await dialog.getByRole("button", { name: "Matin" }).click();
  await dialog.getByLabel("Secteur exclusif").check();
  await expect(dialog.getByText("Récapitulatif")).toBeVisible();
  await expect(dialog).toContainText("08h30 – 12h00");
  await expect(dialog).toContainText("15 km autour de Caen");

  await dialog.getByRole("button", { name: /^Enregistrer et publier/ }).click();
  // Des rendez-vous déjà prévus ce matin-là donnent des avertissements à lire d'abord.
  const confirmAnyway = dialog.getByRole("button", { name: "Enregistrer et publier quand même" });
  if (await confirmAnyway.isVisible({ timeout: 3000 }).catch(() => false)) await confirmAnyway.click();
  await expect(dialog).toBeHidden();

  const [row] = await sql`SELECT policy, published, "startTime", "endTime", "zoneVersion", "perimeterSnapshot" FROM "Tour" WHERE name = ${SECTOR} AND "dateId" = ${planned.id}`;
  expect(row, "l'intervention est enregistrée").toBeTruthy();
  expect(row.policy).toBe("EXCLUSIVE");
  expect(row.published).toBe(true);
  expect([row.startTime, row.endTime]).toEqual(["08:30", "12:00"]);
  expect(row.zoneVersion).toBe(1);
  expect((row.perimeterSnapshot as { radiusKm: number }).radiusKm).toBe(15);
});

test("l'agenda montre l'intervention sur sa journée", async ({ page }) => {
  await login(page);
  await page.goto(`/dashboard/agenda?date=${seeded.id}`);
  await expect(page.getByText(SECTOR).first()).toBeVisible();
});

test("réservation à domicile : l'adresse d'abord, puis les dates près de chez soi", async ({ page }) => {
  await page.route("**/api/address-search**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [CAEN_ADDRESS] }) }));
  await page.addInitScript(() => sessionStorage.clear());
  await page.goto(`/reserver/${slug}`);
  await expect(page.getByText("Quelle consultation souhaitez-vous")).toBeVisible();
  await page.locator("button[aria-pressed]").first().click();
  await page.getByRole("button", { name: "Consultation à domicile", exact: true }).click();
  await page.locator('button[type="submit"]').click();
  await expect(page.getByText("Choisissez votre créneau")).toBeVisible();

  // Pas de calendrier avant l'adresse.
  const address = page.getByLabel("Adresse de la consultation");
  await expect(address).toBeVisible();
  await expect(page.locator('[role="gridcell"]')).toHaveCount(0);

  await address.fill("1 rue ecuyere");
  await page.getByRole("listbox").getByRole("option").first().click();
  await expect(page.getByTestId("nearby-banner")).toContainText("bientôt dans votre secteur");
  await expect(page.getByTestId("nearby-legend")).toBeVisible();
});

test("à l'étape des coordonnées, les créneaux d'une intervention qui couvre l'adresse sont suggérés", async ({ page }) => {
  await page.route("**/api/address-search**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [CAEN_ADDRESS] }) }));
  await page.addInitScript(() => sessionStorage.clear());
  await page.goto(`/reserver/${slug}`);
  await page.locator("button[aria-pressed]").first().click();
  await page.getByRole("button", { name: "Consultation à domicile", exact: true }).click();
  await page.locator('button[type="submit"]').click();
  await page.getByLabel("Adresse de la consultation").fill("1 rue ecuyere");
  await page.getByRole("listbox").getByRole("option").first().click();
  await expect(page.getByTestId("nearby-banner")).toBeVisible();

  // Un jour sans intervention (le premier proposé), puis l'étape suivante.
  await page.locator('[role="gridcell"][aria-disabled="false"]').first().click();
  await page.locator('button:has-text(":")').first().click();
  await page.locator('button[type="submit"]').click();
  await expect(page.getByText("Quelques informations")).toBeVisible();

  const panel = page.getByRole("region", { name: "Un passage est prévu près de chez vous" });
  await expect(panel).toBeVisible({ timeout: 15000 });
  await expect(panel.getByText(SECTOR).first()).toBeVisible();
  await expect(panel.getByText("Secteur : 15 km autour de Caen").first()).toBeVisible();
  const slots = await panel.getByRole("button", { name: /^\d{2}:\d{2}$/ }).allTextContents();
  expect(slots.length).toBeGreaterThan(0);
  for (const slot of slots) {
    expect((slot >= "20:00" && slot < "22:00") || (slot >= "08:30" && slot < "12:00"), `le créneau ${slot} sort des interventions`).toBe(true);
  }
});

test("pas d'avertissement « au-delà du secteur habituel » pour une adresse couverte par une intervention", async ({ page }) => {
  const LE_HAVRE = { id: "76351_test", label: "1 Rue du Port 76600 Le Havre", houseNumber: "1", street: "Rue du Port", postcode: "76600", city: "Le Havre", citycode: "76351", latitude: 49.4944, longitude: 0.1079 };
  const [saved] = await sql`SELECT "serviceAreaLabel", "serviceAreaLatitude", "serviceAreaLongitude", "serviceAreaRadiusKm" FROM "BusinessProfile" WHERE "organizationId" = ${ORG}`;
  await sql`UPDATE "BusinessProfile" SET "serviceAreaLabel" = 'Rouen', "serviceAreaLatitude" = 49.4431, "serviceAreaLongitude" = 1.0993, "serviceAreaRadiusKm" = 10 WHERE "organizationId" = ${ORG}`;
  try {
    let result = CAEN_ADDRESS;
    await page.route("**/api/address-search**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [result] }) }));
    await page.addInitScript(() => sessionStorage.clear());
    await page.goto(`/reserver/${slug}`);
    await page.locator("button[aria-pressed]").first().click();
    await page.getByRole("button", { name: "Consultation à domicile", exact: true }).click();
    await page.locator('button[type="submit"]').click();
    await page.getByLabel("Adresse de la consultation").fill("1 rue ecuyere");
    await page.getByRole("listbox").getByRole("option").first().click();
    await page.locator('[role="gridcell"][aria-disabled="false"]').first().click();
    await page.locator('button:has-text(":")').first().click();
    await page.locator('button[type="submit"]').click();
    await expect(page.getByText("Quelques informations")).toBeVisible();

    // Caen est à plus de 10 km de Rouen, mais une intervention couvre l'adresse.
    await expect(page.getByRole("region", { name: "Un passage est prévu près de chez vous" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("au-delà du secteur habituel")).toHaveCount(0);

    // Une adresse hors de tout secteur garde l'avertissement.
    result = LE_HAVRE;
    await page.goto(`/reserver/${slug}`);
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(`/reserver/${slug}`);
    await page.locator("button[aria-pressed]").first().click();
    await page.getByRole("button", { name: "Consultation à domicile", exact: true }).click();
    await page.locator('button[type="submit"]').click();
    await page.getByLabel("Adresse de la consultation").fill("1 rue du port");
    await page.getByRole("listbox").getByRole("option").first().click();
    await page.locator('[role="gridcell"][aria-disabled="false"]').first().click();
    await page.locator('button:has-text(":")').first().click();
    await page.locator('button[type="submit"]').click();
    await expect(page.getByText("Quelques informations")).toBeVisible();
    await expect(page.getByText("au-delà du secteur habituel").first()).toBeVisible();
  } finally {
    await sql`UPDATE "BusinessProfile" SET "serviceAreaLabel" = ${saved.serviceAreaLabel}, "serviceAreaLatitude" = ${saved.serviceAreaLatitude}, "serviceAreaLongitude" = ${saved.serviceAreaLongitude}, "serviceAreaRadiusKm" = ${saved.serviceAreaRadiusKm} WHERE "organizationId" = ${ORG}`;
  }
});

test("sans le droit de gérer les secteurs, aucun menu n'y mène", async ({ page }) => {
  const [account] = await sql`SELECT permissions FROM "User" WHERE email = ${EMAIL}`;
  await sql`UPDATE "User" SET permissions = array_remove(permissions, 'MANAGE_PUBLIC_SETTINGS') WHERE email = ${EMAIL}`;
  try {
    await login(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard/carte");
    await expect(page.getByRole("link", { name: "Carte des clients" }).first()).toBeVisible();
    await expect(page.locator('a[href="/dashboard/secteurs"]')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard");
    const bar = page.getByRole("navigation", { name: "Navigation principale (mobile)" });
    await expect(bar.getByRole("link", { name: "Clients" })).toBeVisible();
    await expect(page.locator('a[href="/dashboard/secteurs"]')).toHaveCount(0);
  } finally {
    await sql`UPDATE "User" SET permissions = ${account.permissions}::text[] WHERE email = ${EMAIL}`;
  }
});

test("dans « Planifier », le nombre de clients ne couvre pas les boutons de zoom", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/secteurs");
  await page.getByRole("button", { name: "Planifier une intervention" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Planifier une intervention" });
  await dialog.getByLabel("Secteur", { exact: true }).selectOption({ label: SECTOR });
  const badge = dialog.locator("p").filter({ hasText: "dans ce secteur" });
  await expect(badge).toBeVisible();
  const zoom = (await dialog.locator(".leaflet-control-zoom").boundingBox())!;
  const box = (await badge.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(zoom.y + zoom.height);
  if (process.env.SHOTS) await dialog.screenshot({ path: `${process.env.SHOTS}/planifier.png` });
});

test("supprimer un secteur d'un coup annule ses interventions", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/secteurs");
  await page.getByRole("tab", { name: /Mes secteurs/ }).click();
  await page.getByRole("button", { name: `Actions pour ${SECTOR}` }).click();
  await page.getByRole("menuitem", { name: "Supprimer le secteur" }).click();
  const question = page.getByRole("dialog", { name: `Supprimer « ${SECTOR} » ?` });
  await expect(question).toContainText("annulée");
  await question.getByRole("button", { name: "Supprimer le secteur" }).click();
  await expect(page.getByText("Le secteur est supprimé.")).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole("button", { name: `Actions pour ${SECTOR}` })).toHaveCount(0);
  const active = await sql`SELECT count(*)::int AS n FROM "Tour" WHERE "zoneId" = ${`zone-${MARKER}`} AND status = 'ACTIVE'`;
  expect(active[0].n).toBe(0);
});
