import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Lot 3 (mobilité métier) : l'état des écrans AVANT la refonte, pour la
 * maquette et la comparaison avant/après. Captures dans test-results/lot3-avant.
 */
const shot = (name: string) => ({ path: `test-results/lot3-avant/${name}.png`, fullPage: true });

const PAGES = [
  ["accueil", "/dashboard"],
  ["clients", "/dashboard/clients"],
  ["carte", "/dashboard/carte"],
  ["tournees", "/dashboard/tournees"],
  ["relances", "/dashboard/rappels"],
  ["statistiques", "/dashboard/statistiques"],
] as const;

for (const [width, height, device] of [[390, 844, "telephone"], [1440, 900, "ordinateur"]] as const) {
  test(`écrans du lot 3 avant refonte (${device})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    for (const [name, path] of PAGES) {
      await page.goto(path, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      await page.screenshot(shot(`${name}-${device}`));
    }
    // Une fiche client riche : celle qui a le plus de rendez-vous.
    const [client] = await sql`SELECT "clientId" AS id FROM "Appointment" WHERE "clientId" IS NOT NULL GROUP BY "clientId" ORDER BY count(*) DESC LIMIT 1`;
    await page.goto(`/dashboard/clients/${client.id}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await page.screenshot(shot(`fiche-client-${device}`));
    // Une tournée ouverte, si elle existe.
    await page.goto("/dashboard/tournees", { waitUntil: "networkidle" });
    const first = page.locator("main a[href*='/dashboard/tournees?'], main a[href*='/dashboard/tournees/']").first();
    if (await first.count()) {
      await first.click();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1500);
      await page.screenshot(shot(`tournee-ouverte-${device}`));
    }
    expect(true).toBe(true);
  });
}
