import { expect, test } from "./helpers/test";

/**
 * Lot 4 de la refonte (décembre 2026) : page de réservation, composition
 * « Ardoise affinée » validée par Loïc. Chaque test vérifie un écran et en
 * garde une capture dans test-results/lot4 pour la revue.
 */

const slug = "pauline-faucillon";
const shot = (name: string) => `test-results/lot4/${name}.png`;

test.describe("Lot 4 — réservation", () => {
  test("A26/A29 ordinateur : en-tête, une image par consultation, lieu choisi dans la consultation", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/reserver/${slug}`);

    const header = page.locator("header").first();
    await expect(header.getByRole("heading", { level: 1 })).toBeVisible();
    // Photo, logo, ou les initiales : toujours une image à gauche du nom.
    await expect(header.getByTestId("booking-header-images")).toBeVisible();
    await expect(page.getByText("Une demande, pas encore un rendez-vous")).toBeVisible();

    const services = page.locator("button[aria-pressed]");
    const count = await services.count();
    expect(count).toBeGreaterThan(1);
    // Chaque consultation a son image : la photo du praticien, ou la silhouette de l'espèce.
    for (let index = 0; index < count; index += 1) {
      await expect(services.nth(index).locator("img, [data-testid='service-species-art']")).toHaveCount(1);
    }

    await page.locator("button[aria-pressed]").filter({ hasText: "Ostéopathie canine" }).first().click();
    const cabinet = page.getByRole("button", { name: "Consultation au cabinet", exact: true });
    await expect(cabinet).toBeVisible();
    // Le choix du lieu s'ouvre dans la carte de la prestation choisie.
    const selectedCard = page.locator("button[aria-pressed='true']").filter({ hasText: "Ostéopathie canine" }).locator("..");
    await expect(selectedCard.getByRole("button", { name: "Consultation au cabinet", exact: true })).toBeVisible();
    await cabinet.click();
    await expect(cabinet).toHaveAttribute("aria-pressed", "true");
    await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
    await page.screenshot({ path: shot("a26-ordinateur") });
  });

  test("A26 défilement : on reste sur la carte choisie, jamais sur un endroit vide", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/reserver/${slug}`);
    const settle = () => page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));

    // Une carte à deux lieux, puis une autre plus bas : la carte précédente se
    // referme, la nouvelle s'ouvre, et ses lieux sont à l'écran.
    await page.locator("button[aria-pressed]").filter({ hasText: "Ostéopathie canine" }).first().click();
    await settle();
    await page.waitForTimeout(600);
    await page.locator("button[aria-pressed]").filter({ hasText: "Massage canin" }).first().click();
    await settle();
    await page.waitForTimeout(800);
    const massage = page.locator("button[aria-pressed='true']").filter({ hasText: "Massage canin" });
    await expect(massage).toBeInViewport();
    await expect(page.getByRole("button", { name: "Consultation au cabinet", exact: true })).toBeInViewport();

    // Une carte à un seul lieu (posé d'office) : aucun saut vers le bas.
    await page.locator("button[aria-pressed]").filter({ hasText: "Ostéopathie équine" }).first().click();
    await settle();
    await page.waitForTimeout(800);
    await expect(page.locator("button[aria-pressed='true']").filter({ hasText: "Ostéopathie équine" })).toBeInViewport();
    await page.screenshot({ path: shot("a26-defilement") });
  });

  test("A27 : étape 1 marquée complète, premier créneau libre en un geste, Continuer entouré", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/reserver/${slug}`);
    await page.locator("button[aria-pressed]").filter({ hasText: "Ostéopathie canine" }).first().click();
    await page.getByRole("button", { name: "Consultation au cabinet", exact: true }).click();
    await page.getByRole("button", { name: "Continuer" }).click();

    await expect(page.getByText("Choisissez votre créneau")).toBeVisible();
    await expect(page.getByText("Complète").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Modifier : Consultation" })).toBeVisible();

    const first = page.getByTestId("first-free-slot");
    await expect(first).toBeVisible();
    await expect(page.getByRole("button", { name: "Continuer" })).toBeDisabled();
    await first.getByRole("button", { name: "Choisir ce créneau" }).click();
    await expect(first.getByText("Choisi")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continuer" })).toBeEnabled();
    await expect(page.getByTestId("booking-next")).toHaveClass(/guide-pulse/);
    await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
    await page.screenshot({ path: shot("a27-ordinateur") });

    // « Modifier » rouvre l'étape 1 sans perdre le choix.
    await page.getByRole("button", { name: "Modifier : Consultation" }).click();
    await expect(page.locator("button[aria-pressed='true']").filter({ hasText: "Ostéopathie canine" })).toBeVisible();
  });

  test("A27 téléphone : une date choisie amène les heures à l'écran", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/reserver/${slug}`);
    await page.locator("button[aria-pressed]").filter({ hasText: "Ostéopathie canine" }).first().click();
    await page.getByRole("button", { name: "Consultation au cabinet", exact: true }).click();
    await page.getByRole("button", { name: "Continuer" }).click();
    await expect(page.getByText("Choisissez votre créneau")).toBeVisible();
    await page.screenshot({ path: shot("a27-telephone") });

    await page.locator('[role="gridcell"][aria-disabled="false"]').nth(1).click();
    await page.waitForTimeout(900);
    await expect(page.getByText("Choisissez une heure")).toBeInViewport();
    await page.locator("button", { hasText: /^\d{2}:\d{2}$/ }).first().click();
    await expect(page.getByTestId("booking-next")).toHaveClass(/guide-pulse/);
    await expect(page.getByRole("button", { name: "Continuer" })).toBeInViewport();
    await page.screenshot({ path: shot("a27-telephone-heure") });
  });

  test("A26/A29 téléphone : Infos pratiques et choix visibles dès l'arrivée", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/reserver/${slug}`);

    const infos = page.getByRole("link", { name: "Infos pratiques" });
    await expect(infos).toBeVisible();
    await expect(page.locator("button[aria-pressed]").first()).toBeInViewport();
    await page.screenshot({ path: shot("a26-telephone") });

    await page.locator("button[aria-pressed]").filter({ hasText: "Ostéopathie canine" }).first().click();
    await expect(page.getByRole("button", { name: "Consultation à domicile", exact: true })).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
    await page.screenshot({ path: shot("a26-telephone-choix") });

    await infos.click();
    await expect(page.locator("#infos-pratiques")).toBeInViewport();
  });
});
