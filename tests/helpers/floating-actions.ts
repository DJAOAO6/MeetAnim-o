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
  // Téléphone, et agenda sous 1280 px : la gestion est dans le « + » unique (2026-12-22).
  const width = page.viewportSize()?.width ?? 1440;
  if (width < 768 || (width < 1280 && new URL(page.url()).pathname === "/dashboard/agenda")) {
    await page.getByRole("button", { name: /^Actions rapides/ }).click();
    await page.getByRole("menuitem", { name: /^Gestion des rendez-vous/ }).click();
    return;
  }
  await page.locator("[data-floating-actions]").hover();
  await page.locator("[data-floating-actions]").getByRole("button", { name: /^Gestion des rendez-vous/ }).click();
}
