import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Recette du 2026-12-15 (QA-03) : un rendez-vous au cabinet passé à
 * domicile prend le tarif du domicile (décision de Loïc), et inversement.
 */
const stamp = Date.now();
const ID = `e2e-qa03-lieu-${stamp}`;
let service: { name: string; cabinetPrice: number; homePrice: number } | null = null;

test.beforeAll(async () => {
  const rows = await sql`SELECT name, "cabinetPrice", "homePrice" FROM "Service" WHERE active = true AND "homePrice" <> "cabinetPrice" ORDER BY name LIMIT 1`;
  if (rows.length === 0) return;
  service = { name: rows[0].name as string, cabinetPrice: Number(rows[0].cabinetPrice), homePrice: Number(rows[0].homePrice) };
  const [day] = await sql`SELECT to_char((now() AT TIME ZONE 'Europe/Paris')::date + 10, 'YYYY-MM-DD') AS d`;
  await sql`
    INSERT INTO "Appointment" (id, "clientName", "animalName", "animalSpecies", "serviceName", date, start, duration, mode, location, price, status, notes, "updatedAt")
    VALUES (${ID}, ${`Lieu ${stamp}`}, 'Nova', 'Chien', ${service.name}, ${day.d}::date, '10:00', 45, 'CABINET', 'Cabinet', ${service.cabinetPrice}, 'CONFIRMED', '', now())`;
});
test.afterAll(async () => {
  await sql`DELETE FROM "Appointment" WHERE id = ${ID}`;
});

test("cabinet → domicile : le prix suit le tarif du domicile, et revient au cabinet", async ({ page }) => {
  test.skip(!service, "aucune prestation avec deux tarifs différents");
  await page.setViewportSize({ width: 1440, height: 900 });
  const [day] = await sql`SELECT to_char(date, 'YYYY-MM-DD') AS d FROM "Appointment" WHERE id = ${ID}`;
  await page.goto(`/dashboard/agenda?view=week&date=${day.d}`, { waitUntil: "networkidle" });
  const card = page.locator(`[data-testid='agenda-event'][aria-label*="Lieu ${stamp}"]`).first();
  await card.scrollIntoViewIfNeeded();
  await card.click();
  await page.getByRole("dialog").first().getByRole("button", { name: "Modifier", exact: true }).click();

  // Le formulaire « Modifier » de l'agenda : liste « Mode » et champ « Prix ».
  const price = page.getByLabel("Prix");
  await expect(price).toHaveValue(String(service!.cabinetPrice));
  const mode = page.getByLabel(/^Mode/);
  await mode.selectOption("home");
  await expect(price).toHaveValue(String(service!.homePrice));
  await mode.selectOption("cabinet");
  await expect(price).toHaveValue(String(service!.cabinetPrice));

  // Enregistré à domicile : le tarif domicile est celui gardé en base.
  await mode.selectOption("home");
  const address = page.getByLabel(/^Adresse/).first();
  if (await address.isVisible() && !(await address.inputValue())) await address.fill("1 rue du Test");
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect.poll(async () => (await sql`SELECT price, mode::text AS mode FROM "Appointment" WHERE id = ${ID}`)[0]).toEqual({ price: service!.homePrice, mode: "DOMICILE" });
});
