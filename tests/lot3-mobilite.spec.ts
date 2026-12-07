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
