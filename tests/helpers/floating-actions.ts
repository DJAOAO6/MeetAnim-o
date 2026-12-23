import type { Page } from "@playwright/test";

/**
 * Ouvre « Gestion des rendez-vous » depuis le « + », le même sur téléphone,
 * tablette et ordinateur depuis le 2026-12-23.
 */
export async function openAppointmentsManager(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Actions rapides/ }).click();
  await page.getByRole("menuitem", { name: /^Gestion des rendez-vous/ }).click();
}
