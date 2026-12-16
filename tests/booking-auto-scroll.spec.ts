import { config } from "dotenv";
import { expect, test } from "./helpers/test";

config({ path: ".env.local" });

/**
 * « Continuer » toujours à portée, sans défilement automatique qui
 * emmènerait ailleurs (retours de Loïc au lot 4) : à l'étape 1, le bouton
 * est dans la carte choisie ; ensuite, la barre d'actions est collée en bas
 * de l'écran. Choisir un lieu ou une heure ne fait pas bouger la page. Fenêtre volontairement basse, pour que
 * la fin de l'étape soit hors champ.
 */

const professionalSlug = "pauline-faucillon";

test.describe("Tunnel de réservation publique — Continuer toujours visible, page immobile", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 480 });
    await page.goto(`/reserver/${professionalSlug}`);
  });

  test("Continuer est dans la carte choisie, et choisir un lieu ne fait pas défiler la page", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Continuer" })).toHaveCount(0);

    await page.getByText("Ostéopathie canine").first().click();
    await page.waitForTimeout(700);
    const card = page.locator("button[aria-pressed='true']").filter({ hasText: "Ostéopathie canine" }).locator("..");
    const continueButton = card.getByRole("button", { name: "Continuer" });
    await expect(continueButton).toBeInViewport();
    await expect(continueButton).toBeDisabled();

    const before = await page.evaluate(() => window.scrollY);
    await page.getByText("Au cabinet", { exact: true }).click();
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    // L'en-tête affiche aussi « À domicile » : on vise le bouton du lieu.
    await page.getByRole("button", { name: "Consultation à domicile" }).click();
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);

    await expect(continueButton).toBeEnabled();
  });

  test("choisir une heure ne fait pas défiler la page, et Continuer est à l'écran", async ({ page }) => {
    await page.getByText("Ostéopathie canine").first().click();
    await page.getByText("Au cabinet", { exact: true }).click();
    await page.getByRole("button", { name: "Continuer" }).click();
    await page.waitForTimeout(600);

    const firstAvailableDate = page.locator('[role="gridcell"][aria-disabled="false"]').first();
    await firstAvailableDate.click();
    await page.waitForTimeout(700);

    const firstSlot = page.locator("button", { hasText: /^\d{2}:\d{2}$/ }).first();
    await firstSlot.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    await firstSlot.click();
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);

    await expect(page.getByRole("button", { name: "Continuer" })).toBeInViewport();
  });
});
