import type { Page } from "@playwright/test";

/**
 * Ouvre « Gestion des rendez-vous » depuis les boutons flottants.
 *
 * Depuis la refonte de décembre 2026, les deux boutons sont empilés : la
 * gestion dépasse à peine derrière « Nouveau rendez-vous » et ne se déploie
 * qu'au survol de la pile. Un clic direct visait le centre du bouton, caché
 * sous son voisin, et attendait trente secondes. On survole donc la pile
 * d'abord, comme le fait la souris.
 */
export async function openAppointmentsManager(page: Page): Promise<void> {
  // Sous 768 px : le bouton flottant du téléphone (chantier 8, phase 2), seul, sans pile.
  if ((page.viewportSize()?.width ?? 1440) < 768) {
    await page.locator("[data-floating-mobile]").getByRole("button", { name: /^Gestion des rendez-vous/ }).click();
    return;
  }
  await page.locator("[data-floating-actions]").hover();
  await page.locator("[data-floating-actions]").getByRole("button", { name: /^Gestion des rendez-vous/ }).click();
}
