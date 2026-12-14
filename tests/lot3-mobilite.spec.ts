import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Lot 3 (mobilité métier, maquette validée le 7 décembre 2026).
 * Captures dans test-results/lot3.
 */
const shot = (name: string, fullPage = false) => ({ path: `test-results/lot3/${name}.png`, fullPage });
const stamp = Date.now();
const NEXT = `e2e-lot3-prochain-${stamp}`;

test.describe("A12 — accueil téléphone", () => {
  test.beforeAll(async () => {
    const [today] = await sql`SELECT to_char((now() AT TIME ZONE 'Europe/Paris')::date, 'YYYY-MM-DD') AS d`;
    const [client] = await sql`SELECT id, "firstName", "lastName", phone FROM "Client" WHERE phone IS NOT NULL LIMIT 1`;
    await sql`
      INSERT INTO "Appointment" (id, "clientId", "clientName", "animalName", "animalSpecies", "serviceName", date, start, duration, mode, location, price, status, notes, "updatedAt")
      VALUES (${NEXT}, ${client.id}, ${`${client.firstName} ${client.lastName}`}, 'Lot3', 'Chien', 'Ostéopathie canine', ${today.d}::date, '23:30', 30, 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now())`;
  });
  test.afterAll(async () => { await sql`DELETE FROM "Appointment" WHERE id = ${NEXT}`; });

  test("prochain rendez-vous, demandes et disponibilités en tête", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const evening = new Date();
    evening.setHours(23, 0, 0, 0);
    await page.clock.setFixedTime(evening);
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    const glance = page.getByTestId("dashboard-phone-glance");
    await expect(glance.getByRole("region", { name: "Prochain rendez-vous" })).toContainText("23:30");
    await expect(glance.getByRole("link", { name: "Appeler" })).toHaveAttribute("href", /^tel:/);
    await expect(page.getByTestId("dashboard-availability").getByRole("button", { name: "Gérer" })).toBeVisible();
    await page.screenshot(shot("accueil-telephone"));
    await page.screenshot(shot("accueil-telephone-entier", true));
  });

  test("à 1440 px, rien ne change", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("dashboard-phone-glance")).toBeHidden();
    await expect(page.getByRole("button", { name: "Gérer les disponibilités" })).toBeVisible();
  });
});

test.describe("A18 — relances", () => {
  const REM = `e2e-lot3-relance-${stamp}`;
  test.beforeAll(async () => {
    const [animal] = await sql`SELECT a.id, a."clientId" FROM "Animal" a JOIN "Client" c ON c.id = a."clientId" LIMIT 1`;
    await sql`INSERT INTO "Reminder" (id, "clientId", "animalId", "lastConsultation", delay, "dueDate", status, "updatedAt")
      VALUES (${REM}, ${animal.clientId}, ${animal.id}, now() - interval '7 months', 'SIX_MONTHS', (now() - interval '29 days')::date, 'DUE', now())`;
  });
  test.afterAll(async () => { await sql`DELETE FROM "Reminder" WHERE id = ${REM}`; });

  test("téléphone : les chiffres filtrent, une ligne par relance", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/rappels?filtre=a-relancer", { waitUntil: "networkidle" });
    // Onglets de statut avec compteurs depuis décembre 2026 (ils remplacent
    // les quatre cartes chiffrées).
    const tabs = page.getByRole("tablist", { name: "Statut des rappels" });
    const due = tabs.getByRole("tab", { name: /À relancer/ });
    await expect(due).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText(/En retard de \d+ jours?/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Relancer" }).first()).toBeVisible();
    await page.screenshot(shot("relances-telephone"));
    await tabs.getByRole("tab", { name: /À venir/ }).click();
    await expect(due).toHaveAttribute("aria-selected", "false");
    await expect(page.getByText(/En retard de/)).toHaveCount(0);
  });
});

test.describe("A15 — fiche client téléphone", () => {
  test("gestes en tête, sommaire collant, rappel sous l'animal", async ({ page }) => {
    const [client] = await sql`SELECT c.id FROM "Client" c WHERE c.phone IS NOT NULL AND c.address <> '' AND c."archivedAt" IS NULL AND EXISTS (SELECT 1 FROM "Animal" a WHERE a."clientId" = c.id) ORDER BY c."createdAt" LIMIT 1`;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/dashboard/clients/${client.id}`, { waitUntil: "networkidle" });
    const quick = page.getByTestId("client-quick-actions");
    await expect(quick.getByRole("link", { name: "Appeler" })).toHaveAttribute("href", /^tel:/);
    await expect(quick.getByRole("link", { name: "Itinéraire" })).toHaveAttribute("href", /google\.com\/maps\/dir/);
    await expect(quick.getByRole("button", { name: "Nouveau rendez-vous" })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Sections de la fiche" });
    await expect(nav.getByRole("link", { name: /Séances/ })).toBeVisible();
    await page.screenshot(shot("fiche-telephone"));
    await nav.getByRole("link", { name: /Documents/ }).click();
    await expect(nav).toBeInViewport();
    await page.screenshot(shot("fiche-telephone-documents"));
  });
});

test.describe("A21 — statistiques téléphone", () => {
  let opened = false;
  let permissions: string[] = [];
  test.beforeAll(async () => {
    const [user] = await sql`SELECT permissions FROM "User" WHERE email = 'praticien-test@pf-osteo-animale.fr'`;
    permissions = user.permissions;
    await sql`UPDATE "User" SET permissions = array_append(permissions, 'VIEW_FINANCES') WHERE email = 'praticien-test@pf-osteo-animale.fr' AND NOT ('VIEW_FINANCES' = ANY(permissions))`;
    const rows = await sql`UPDATE "Organization" SET modules = array_append(modules, 'STATISTICS')
      WHERE id = (SELECT "organizationId" FROM "User" WHERE email = 'praticien-test@pf-osteo-animale.fr') AND NOT ('STATISTICS' = ANY(modules)) RETURNING id`;
    opened = rows.length > 0;
  });
  test.afterAll(async () => {
    await sql`UPDATE "User" SET permissions = ${permissions} WHERE email = 'praticien-test@pf-osteo-animale.fr'`;
    if (opened) await sql`UPDATE "Organization" SET modules = array_remove(modules, 'STATISTICS') WHERE id = (SELECT "organizationId" FROM "User" WHERE email = 'praticien-test@pf-osteo-animale.fr')`;
  });

  test("période et filtres sur une ligne, chiffres en 2 × 2", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/statistiques", { waitUntil: "networkidle" });
    const filters = page.getByRole("button", { name: /^Filtres/ });
    await expect(filters).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Espèce", exact: true })).toBeHidden();
    await page.screenshot(shot("stats-telephone"));
    await filters.click();
    await expect(page.getByRole("combobox", { name: "Espèce", exact: true })).toBeVisible();
  });
});

test.describe("A16 — carte téléphone", () => {
  test("carte d'abord, recherche et modes au-dessus, liste en tiroir", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/carte", { waitUntil: "networkidle" });
    await expect(page.getByTestId("map-species-button")).toBeHidden();
    await page.waitForTimeout(1500);
    await page.screenshot(shot("carte-telephone"));
    await page.screenshot(shot("carte-telephone-entier", true));
    await page.getByRole("button", { name: /^Filtres et réglages de la carte/ }).click();
    await expect(page.getByTestId("map-species-button")).toBeVisible();
  });
});

test.describe("A17 — tournée « En route »", () => {
  const DAY = "2027-03-18";
  const TAG = `E2ELot3Route${stamp}`;
  const ids = { client: `c-lot3-${stamp}`, run: `tr-lot3-${stamp}`, a1: `a1-lot3-${stamp}`, a2: `a2-lot3-${stamp}` };
  test.beforeAll(async () => {
    await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${ids.client}, 'Prénom', ${TAG}, '0611223344', 'lot3-route@example.fr', 'Rouen', '12 rue de Test', now())`;
    for (const [id, start, animal] of [[ids.a1, "09:00", "Ruby"], [ids.a2, "10:15", "Corentin"]]) {
      await sql`INSERT INTO "Appointment" (id, "clientId", "clientName", "animalName", "animalSpecies", "serviceName", date, start, duration, mode, location, "postalCode", city, latitude, longitude, price, status, notes, "createdAt", "updatedAt")
        VALUES (${id}, ${ids.client}, ${"Client " + TAG}, ${animal}, 'Chien', 'Ostéopathie canine', ${DAY}::date, ${start}, 45, 'DOMICILE', '12 rue de Test', '76000', 'Rouen', 49.4432, 1.0999, 60, 'CONFIRMED', '', now(), now())`;
    }
    await sql`INSERT INTO "TourRun" (id, "userId", date, name, "startType", "startAddress", "startLatitude", "startLongitude", "endType", "endAddress", "endLatitude", "endLongitude", "createdAt", "updatedAt")
      SELECT ${ids.run}, u.id, ${DAY}::date, ${"Tournée " + TAG}, 'CABINET', 'Cabinet', 49.44, 1.09, 'CABINET', 'Cabinet', 49.44, 1.09, now(), now() FROM "User" u WHERE u.email = 'praticien-test@pf-osteo-animale.fr'`;
    let order = 0;
    for (const [id, label, time] of [[ids.a1, "Ruby · Client", "09:00"], [ids.a2, "Corentin · Client", "10:15"]]) {
      await sql`INSERT INTO "TourStop" (id, "tourRunId", "appointmentId", "order", type, label, address, latitude, longitude, "arrivalTime", "createdAt", "updatedAt")
        VALUES (${`s-${id}`}, ${ids.run}, ${id}, ${order++}, 'APPOINTMENT', ${label}, '12 rue de Test, Rouen', 49.4432, 1.0999, ${time}, now(), now())`;
    }
  });
  test.afterAll(async () => {
    await sql`DELETE FROM "TourRun" WHERE id = ${ids.run}`;
    await sql`DELETE FROM "Appointment" WHERE "clientId" = ${ids.client}`;
    await sql`DELETE FROM "Client" WHERE id = ${ids.client}`;
  });

  test("le jour même, le prochain arrêt en grand ; « Consultation terminée » passe au suivant", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date(`${DAY}T08:30:00`));
    await page.goto(`/dashboard/tournees?date=${DAY}`, { waitUntil: "networkidle" });
    const live = page.getByTestId("tour-run-live");
    await expect(live).toBeVisible();
    await expect(live).toContainText("Prochain arrêt · 1 sur 2");
    await expect(live.getByRole("link", { name: "Y aller" })).toHaveAttribute("href", /google\.com\/maps\/dir/);
    await expect(live.getByRole("link", { name: "Appeler" })).toHaveAttribute("href", /^tel:/);
    await page.screenshot(shot("tournee-en-route"));
    await live.getByRole("button", { name: "Consultation terminée" }).click();
    await page.getByRole("dialog", { name: "Consultation réalisée ?" }).getByRole("button", { name: "Oui, réalisée" }).click();
    await expect(live).toContainText("Prochain arrêt · 2 sur 2", { timeout: 10000 });
    await live.getByRole("button", { name: "Voir sur la carte" }).click();
    await expect(live).toBeHidden();
    await expect(page.getByRole("tab", { name: "Préparer" })).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("A14 — sélection multiple des clients", () => {
  test("sur téléphone, la barre se pose au-dessus des onglets sans couvrir la liste", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Sélectionner", exact: true }).click();
    await page.getByRole("checkbox").filter({ visible: true }).first().check();
    const bar = page.getByTestId("clients-selection-bar");
    await expect(bar).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Navigation principale (mobile)" });
    const barBox = (await bar.boundingBox())!;
    const tabsBox = (await tabs.boundingBox())!;
    expect(barBox.y + barBox.height).toBeLessThanOrEqual(tabsBox.y);
    expect(barBox.height).toBeLessThan(80);
    // En bas de page, la dernière fiche reste au-dessus de la barre.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const lastRow = page.locator('section[aria-labelledby="clients-count"]');
    const listBottom = (await lastRow.boundingBox())!;
    expect(listBottom.y + listBottom.height).toBeLessThanOrEqual((await bar.boundingBox())!.y + 1);
    await page.screenshot(shot("clients-selection-telephone"));
  });
});
