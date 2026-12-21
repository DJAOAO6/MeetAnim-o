import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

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
    // Refonte « couverture » : l’encart devient « Comment ça se passe ».
    await expect(page.getByText("Vous envoyez votre demande")).toBeVisible();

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

  test("A26 : aucune carte cochée d'avance, ni à l'arrivée, ni au retour sur la page, ni pour le lieu", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/reserver/${slug}`);
    await expect(page.locator("button[aria-pressed]").first()).toBeVisible();
    await expect(page.locator("button[aria-pressed='true']")).toHaveCount(0);

    // Une consultation pratiquée en un seul lieu : le lieu n'est pas coché pour autant.
    await page.locator("button[aria-pressed]").filter({ hasText: "Ostéopathie équine" }).first().click();
    await expect(page.getByRole("button", { name: "Consultation à domicile", exact: true })).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("button", { name: "Continuer" })).toBeDisabled();

    // Revenir sur la page après un choix à l'étape 1 : rien n'est coché.
    await page.reload();
    await expect(page.locator("button[aria-pressed]").first()).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page.locator("button[aria-pressed='true']")).toHaveCount(0);
  });

  test("A27 : étape 1 marquée complète, temps de recherche des dates puis des heures, Continuer entouré", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/reserver/${slug}`);
    await page.locator("button[aria-pressed]").filter({ hasText: "Ostéopathie canine" }).first().click();
    await page.getByRole("button", { name: "Consultation au cabinet", exact: true }).click();
    await page.getByRole("button", { name: "Continuer" }).click();

    await expect(page.getByText("Recherche des prochaines disponibilités")).toBeVisible();
    await expect(page.getByText("Choisissez votre créneau")).toBeVisible();
    await expect(page.getByText("Complète", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Modifier : Consultation" })).toBeVisible();
    await expect(page.getByText("Premier créneau libre")).toHaveCount(0);

    await page.locator('[role="gridcell"][aria-disabled="false"]').first().click();
    await expect(page.getByText("Recherche des heures disponibles")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continuer" })).toBeDisabled();
    await page.locator("button", { hasText: /^\d{2}:\d{2}$/ }).first().click();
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

  test("A27 coordonnées : rubriques Complète / À compléter, erreur sous le champ, halo une fois tout rempli", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/reserver/${slug}`);
    await page.locator("button[aria-pressed]").filter({ hasText: "Ostéopathie canine" }).first().click();
    await page.getByRole("button", { name: "Consultation au cabinet", exact: true }).click();
    await page.getByRole("button", { name: "Continuer" }).click();
    await page.locator('[role="gridcell"][aria-disabled="false"]').first().click();
    await page.locator("button", { hasText: /^\d{2}:\d{2}$/ }).first().click();
    await page.getByRole("button", { name: "Continuer" }).click();
    await expect(page.getByText("Quelques informations")).toBeVisible();
    await expect(page.getByText("À compléter", { exact: true }).first()).toBeVisible();

    // Erreur sous le champ, pas à côté de l'intitulé.
    await page.locator("#booking-details-firstName").fill("Camille");
    await page.locator("#booking-details-phone").fill("12");
    await page.locator("#booking-details-phone").blur();
    const error = page.locator("#booking-details-phone-error");
    await expect(error).toBeVisible();
    const fieldBox = await page.locator("#booking-details-phone").boundingBox();
    const errorBox = await error.boundingBox();
    expect(errorBox!.y).toBeGreaterThan(fieldBox!.y + fieldBox!.height - 1);
    await page.screenshot({ path: shot("a27-coordonnees-erreur") });

    // Coordonnées complètes : la rubrique suivante s'ouvre et son premier champ vient à l'écran.
    await page.locator("#booking-details-lastName").fill("Martin");
    await page.locator("#booking-details-phone").fill("0612345678");
    await page.locator("#booking-details-email").fill("camille.lot4@example.com");
    await page.locator("#booking-details-email").blur();
    await expect(page.locator("#booking-details-header-contact").getByText("Complète", { exact: true })).toBeVisible();
    await page.waitForTimeout(900);
    await expect(page.locator("#booking-details-panel-address input").first()).toBeInViewport();
    await page.screenshot({ path: shot("a27-coordonnees-suite") });
  });

  test("une longue colonne d'infos ne creuse pas de vide entre les blocs (2026-12-21)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/reserver/${slug}`);
    const infos = page.locator("#infos-pratiques");
    await expect(infos).toBeVisible();
    // Une colonne bien plus haute que le parcours, comme avec beaucoup d'infos.
    await infos.evaluate((el) => { el.style.minHeight = "1600px"; });
    const steps = (await page.getByRole("region", { name: "Comment ça se passe" }).boundingBox())!;
    const lastService = (await page.locator("button[aria-pressed]").last().boundingBox())!;
    // Marge intérieure de la carte du parcours, puis l'espace entre deux blocs.
    expect(steps.y - (lastService.y + lastService.height)).toBeLessThanOrEqual(80);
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
  test("A28 : vérifier (Modifier par partie, case en erreur, halo), un seul envoi au double clic, écran « Demande envoyée »", async ({ page }) => {
    const sql = neon(process.env.DATABASE_URL!);
    const lastName = "Lot4Envoi";
    await sql`DELETE FROM "Appointment" WHERE "clientName" LIKE ${"%" + lastName}`;
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/reserver/${slug}`);
      await page.locator("button[aria-pressed]").filter({ hasText: "Ostéopathie canine" }).first().click();
      await page.getByRole("button", { name: "Consultation au cabinet", exact: true }).click();
      await page.getByRole("button", { name: "Continuer" }).click();
      await page.locator('[role="gridcell"][aria-disabled="false"]').first().click();
      await page.locator("button", { hasText: /^\d{2}:\d{2}$/ }).first().click();
      await page.getByRole("button", { name: "Continuer" }).click();

      await page.locator("#booking-details-firstName").fill("Camille");
      await page.locator("#booking-details-lastName").fill(lastName);
      await page.locator("#booking-details-phone").fill("0612345678");
      await page.locator("#booking-details-email").fill("camille.lot4envoi@example.com");
      await page.locator("#booking-details-email").blur();
      await page.waitForTimeout(400);
      for (const [selector, value] of [["#booking-details-address", "1 rue des Tests"], ["#booking-details-postalCode", "76000"], ["#booking-details-city", "Rouen"]] as const) {
        const field = page.locator(selector);
        if (await field.count()) { await field.fill(value); await field.blur(); }
      }
      await page.waitForTimeout(400);
      await page.locator("#booking-details-animalName").fill("Filou");
      await page.locator("#booking-details-reason").fill("Boiterie depuis une semaine");
      await page.locator("#booking-details-reason").blur();
      await page.getByRole("button", { name: "Continuer" }).click();

      await expect(page.getByRole("heading", { name: "Vérifiez votre demande" })).toBeVisible();
      await expect(page.getByText("Ce n’est pas encore un rendez-vous")).toBeVisible();
      for (const part of ["Consultation", "Date et heure", "Vos coordonnées", "Votre animal"]) {
        await expect(page.getByRole("button", { name: `Modifier : ${part}` })).toBeVisible();
      }
      // Pas d'ajout à l'agenda avant l'envoi.
      await expect(page.getByText("Google Agenda")).toHaveCount(0);

      await page.getByRole("button", { name: "Envoyer ma demande" }).click();
      await expect(page.locator("#booking-consent-error")).toBeVisible();
      await page.getByRole("checkbox").check();
      await expect(page.getByTestId("booking-next")).toHaveClass(/guide-pulse/);
      await page.screenshot({ path: shot("a28-verifier"), fullPage: true });

      await page.getByRole("button", { name: "Envoyer ma demande" }).dblclick();
      await expect(page.getByRole("heading", { name: /Demande envoyée à/ })).toBeVisible({ timeout: 15000 });
      await expect(page.getByText("Montant", { exact: true })).toBeVisible();
      await expect(page.getByText("Référence", { exact: true })).toBeVisible();
      await expect(page.getByText("Noter la date en attendant")).toBeVisible();
      await page.screenshot({ path: shot("a28-envoyee"), fullPage: true });

      const sent = await sql`SELECT id FROM "Appointment" WHERE "clientName" LIKE ${"%" + lastName}`;
      expect(sent).toHaveLength(1);
    } finally {
      await sql`DELETE FROM "Appointment" WHERE "clientName" LIKE ${"%" + lastName}`;
    }
  });
});
