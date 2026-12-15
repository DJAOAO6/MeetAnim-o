import { expect, test } from "./helpers/test";

/**
 * Recette du 2026-12-15 (QA-10) : à 360 px, la recherche de la carte garde
 * une indication lisible, et les commandes ne recouvrent plus la mention
 * OpenStreetMap, qui reste visible.
 */
type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test("carte à 360 px : recherche courte, mention visible et dégagée", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/dashboard/carte", { waitUntil: "networkidle" });

  await expect(page.getByPlaceholder("Client, animal, lieu…")).toBeVisible();

  const attribution = page.locator(".leaflet-control-attribution").first();
  await expect(attribution).toBeVisible();
  const attributionBox = (await attribution.boundingBox())!;
  const controls = page.locator(".map-overlay-top, .leaflet-control-zoom");
  for (let index = 0; index < await controls.count(); index++) {
    const box = await controls.nth(index).boundingBox();
    if (box) expect(overlaps(attributionBox, box), `commande ${index} sur la mention`).toBe(false);
  }
  await page.screenshot({ path: "test-results/qa/carte-360.png" });
});
