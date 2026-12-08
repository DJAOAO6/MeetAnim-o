import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Refonte de l'accueil (maquettes validées par Loïc le 2026-12-08).
 * Captures dans test-results/accueil.
 */
const shot = (name: string) => ({ path: `test-results/accueil/${name}.png` });

test.describe("phase 3 — disponibilités selon l'heure", () => {
  test.describe.configure({ mode: "serial" });
  let original: { cabinetAvailable: boolean; homeAvailable: boolean; practiceMode: string } | undefined;

  test.beforeAll(async () => {
    const [row] = await sql`SELECT "cabinetAvailable", "homeAvailable", "practiceMode" FROM "BusinessProfile" WHERE "organizationId" = 'org-1002-pattes'`;
    original = row as typeof original;
    await sql`UPDATE "BusinessProfile" SET "cabinetAvailable" = true, "homeAvailable" = true, "practiceMode" = 'BOTH' WHERE "organizationId" = 'org-1002-pattes'`;
  });

  test.afterAll(async () => {
    if (!original) return;
    await sql`UPDATE "BusinessProfile" SET "cabinetAvailable" = ${original.cabinetAvailable}, "homeAvailable" = ${original.homeAvailable}, "practiceMode" = ${original.practiceMode} WHERE "organizationId" = 'org-1002-pattes'`;
  });

  for (const [hourOfDay, expected, label] of [
    [6, /Commence à \d{1,2}h\d{2}|Pas de consultation aujourd’hui/, "matin"],
    [10, /En consultation jusqu’à \d{1,2}h\d{2}|Commence à|Pause, reprise à|Pas de consultation aujourd’hui/, "journee"],
    [23, /Journée terminée|Pas de consultation aujourd’hui/, "soir"],
  ] as const) {
    test(`à ${hourOfDay} h : ${label}`, async ({ page }) => {
      const at = new Date();
      at.setHours(hourOfDay, 0, 0, 0);
      await page.clock.setFixedTime(at);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/dashboard", { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Bonjour \S+$/);
      const card = page.getByTestId("dashboard-availability");
      for (const mode of ["cabinet", "home"]) {
        const tile = card.locator(`li[data-mode='${mode}']`);
        await expect(tile).toContainText(expected);
        await expect(tile).not.toContainText(/Ouvert|Fermé/);
      }
      await expect(card.getByRole("button", { name: "Gérer les disponibilités" })).toBeVisible();
      await card.screenshot(shot(`dispos-${label}-1440`));
      if (hourOfDay === 10) {
        await page.setViewportSize({ width: 390, height: 844 });
        const manage = card.getByRole("button", { name: "Gérer les disponibilités" });
        await expect(manage.getByText("Gérer", { exact: true })).toBeVisible();
        await expect(manage.getByText("Gérer les disponibilités", { exact: true })).toBeHidden();
        await card.screenshot(shot("dispos-journee-390"));
      }
    });
  }
});
