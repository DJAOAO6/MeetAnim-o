import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Recette du 2026-12-15 (QA-04) : un rayon enregistré hors de la liste
 * (40 km) s'affiche tel quel dans Paramètres → Mon cabinet, au lieu du
 * premier choix (10 km), et l'aperçu dit la même chose.
 */
const SLUG = "pauline-faucillon";
let saved: Record<string, unknown> | null = null;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const [row] = await sql`SELECT "serviceAreaLabel", "serviceAreaLatitude", "serviceAreaLongitude", "serviceAreaRadiusKm", "practiceMode"::text AS "practiceMode" FROM "BusinessProfile" WHERE slug = ${SLUG}`;
  saved = row;
  await sql`UPDATE "BusinessProfile" SET "serviceAreaLabel" = 'Rouen', "serviceAreaLatitude" = 49.4431, "serviceAreaLongitude" = 1.0993, "serviceAreaRadiusKm" = 40, "practiceMode" = 'BOTH' WHERE slug = ${SLUG}`;
});

test.afterAll(async () => {
  if (!saved) return;
  await sql`UPDATE "BusinessProfile" SET "serviceAreaLabel" = ${saved.serviceAreaLabel as string | null}, "serviceAreaLatitude" = ${saved.serviceAreaLatitude as number | null},
    "serviceAreaLongitude" = ${saved.serviceAreaLongitude as number | null}, "serviceAreaRadiusKm" = ${saved.serviceAreaRadiusKm as number | null},
    "practiceMode" = ${saved.practiceMode as string}::"PracticeMode" WHERE slug = ${SLUG}`;
});

test("un rayon de 40 km s'affiche à 40 km dans le sélecteur et l'aperçu", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/parametres", { waitUntil: "networkidle" });
  const radius = page.getByLabel("Jusqu’où vous déplacez-vous ?");
  await radius.scrollIntoViewIfNeeded();
  await expect(radius).toHaveValue("40");
  await expect(radius.locator("option:checked")).toHaveText("40 km");
  await expect(page.getByText("Se déplace jusqu’à 40 km autour de Rouen").first()).toBeVisible();
});
