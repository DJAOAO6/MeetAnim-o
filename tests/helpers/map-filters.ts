import type { Locator, Page } from "@playwright/test";

/**
 * Carte des clients (refonte de décembre 2026) : espèces, relances, zone,
 * tri et vues enregistrées sont dans le panneau « Filtres » ; les quatre
 * lectures de la carte dans le menu « Vue ».
 */
export function mapFiltersPanel(page: Page): Locator {
  return page.getByRole("dialog", { name: "Filtres et tri" });
}

export async function openMapFilters(page: Page): Promise<Locator> {
  const panel = mapFiltersPanel(page);
  if (!(await panel.isVisible())) await page.getByRole("button", { name: /^Filtres/ }).click();
  await panel.waitFor();
  return panel;
}

export async function closeMapFilters(page: Page): Promise<void> {
  const panel = mapFiltersPanel(page);
  if (await panel.isVisible()) await page.keyboard.press("Escape");
  await panel.waitFor({ state: "hidden" });
}

/** Une case ou un bouton radio du panneau, par section (« Espèce ») et libellé. */
export async function mapFilter(page: Page, section: string, label: string | RegExp): Promise<Locator> {
  const panel = await openMapFilters(page);
  return panel.getByRole("group", { name: section }).getByLabel(label, typeof label === "string" ? { exact: true } : undefined);
}

/** Clique une pastille du panneau : la case elle-même est masquée, on clique son libellé. */
export async function clickMapFilter(page: Page, section: string, label: string | RegExp): Promise<void> {
  const input = await mapFilter(page, section, label);
  await input.locator("xpath=..").click();
}

/** Change la lecture de la carte : Clients, Activité, Relances, Tournées. */
export async function chooseMapMode(page: Page, label: string): Promise<void> {
  await page.getByRole("button", { name: /^Vue de la carte/ }).click();
  await page.getByRole("menuitemradio", { name: new RegExp(`^${label}`) }).click();
}
