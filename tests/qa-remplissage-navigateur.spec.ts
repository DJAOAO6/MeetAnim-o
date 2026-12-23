import { expect, test } from "./helpers/test";

/**
 * « Mon compte » contient des champs « mot de passe ». Le gestionnaire de
 * mots de passe du navigateur écrivait l'e-mail enregistré dans la recherche
 * du haut de page, qui s'ouvrait par-dessus les réglages.
 */
test("Mon compte : le remplissage automatique du navigateur n'ouvre pas la recherche", async ({ page }) => {
  await page.goto("/dashboard/parametres/compte", { waitUntil: "networkidle" });
  const search = page.getByRole("combobox", { name: /^Rechercher un client, un animal/ }).first();
  await expect(search).toBeVisible();

  // Chaque mot de passe a son identifiant à côté : le navigateur n'en cherche plus ailleurs.
  const orphans = await page.locator('input[type="password"]').evaluateAll((fields) =>
    fields.filter((field) => !(field as HTMLInputElement).form?.querySelector('input[autocomplete="username"]')).length);
  expect(await page.locator('input[type="password"]').count()).toBeGreaterThan(0);
  expect(orphans, "mot de passe sans identifiant").toBe(0);

  // Et s'il écrit quand même dans la recherche, sans que personne n'y soit : rien ne s'ouvre.
  await search.evaluate((field) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "quelquun@example.fr");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(search).toHaveAttribute("aria-expanded", "false");
  await expect(search).toHaveValue("");

  // Une vraie recherche marche toujours.
  await search.fill("zzzz");
  await expect(search).toHaveValue("zzzz");
  await expect(page.getByText("Rien ne correspond.", { exact: false })).toBeVisible();
});
