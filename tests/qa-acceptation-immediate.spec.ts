import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Recette du 2026-12-15 (QA-02) : « Demande acceptée » ne s'affiche qu'une
 * fois l'acceptation enregistrée. Un rechargement juste après ne la perd
 * plus, et il n'y a plus de bouton « Annuler » qui la retienne.
 */
const stamp = Date.now();
const PENDING = `e2e-qa02-attente-${stamp}`;

test.beforeAll(async () => {
  // Dans neuf jours : toujours dans le futur.
  const [day] = await sql`SELECT to_char((now() AT TIME ZONE 'Europe/Paris')::date + 9, 'YYYY-MM-DD') AS d`;
  await sql`
    INSERT INTO "Appointment" (id, "clientName", "animalName", "animalSpecies", "serviceName", date, start, duration, mode, location, price, status, notes, "updatedAt")
    VALUES (${PENDING}, ${`Rechargement ${stamp}`}, 'Pixel', 'Chien', 'Ostéopathie canine', ${day.d}::date, '10:00', 45, 'CABINET', 'Cabinet', 60, 'PENDING', '', now())`;
});
test.afterAll(async () => {
  await sql`DELETE FROM "Appointment" WHERE id = ${PENDING}`;
});

test("accepter puis recharger aussitôt : la demande reste acceptée", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const [day] = await sql`SELECT to_char(date, 'YYYY-MM-DD') AS d FROM "Appointment" WHERE id = ${PENDING}`;
  await page.goto(`/dashboard/agenda?view=week&date=${day.d}`, { waitUntil: "networkidle" });
  const card = page.locator(`[data-testid='agenda-event'][aria-label*="Rechargement ${stamp}"]`).first();
  await card.scrollIntoViewIfNeeded();
  await card.click();
  await page.getByRole("dialog").first().getByRole("button", { name: "Accepter la demande" }).click();
  await page.getByRole("dialog", { name: "Accepter cette demande ?" }).getByRole("button", { name: "Accepter la demande" }).click();

  // Le message arrive après l'enregistrement, sans « Annuler ».
  const toast = page.getByText(/Demande de Pixel acceptée/);
  await expect(toast).toBeVisible();
  const [row] = await sql`SELECT status FROM "Appointment" WHERE id = ${PENDING}`;
  expect(row.status).toBe("CONFIRMED");
  await expect(page.locator("[data-sonner-toast]").getByRole("button", { name: "Annuler" })).toHaveCount(0);

  await page.reload({ waitUntil: "networkidle" });
  const [after] = await sql`SELECT status FROM "Appointment" WHERE id = ${PENDING}`;
  expect(after.status).toBe("CONFIRMED");
});
