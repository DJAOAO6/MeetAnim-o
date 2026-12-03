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
  await page.locator("[data-floating-actions]").hover();
  await page.getByRole("button", { name: /^Gestion des rendez-vous/ }).first().click();
}
