import { expect, test, type Page } from "./helpers/test";

/**
 * Nouvelle version mise en ligne pendant qu'un onglet est ouvert : la page ne
 * se recharge jamais d'elle-même, et la saisie en cours reste.
 */
const NOTES = [
  { id: "e2e-nouvelle", items: ["Première nouveauté", "Deuxième nouveauté"] },
  { id: "2026-12-21-themes", items: ["Déjà connue"] },
];

async function deployNewVersion(page: Page) {
  await page.route("**/api/version", (route) => route.fulfill({ json: { version: "version-suivante", notes: NOTES } }));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}

test.beforeEach(async ({ page, request }) => {
  const { version } = await (await request.get("/api/version")).json();
  test.skip(!version, "sans version de construction (next dev), aucune mise à jour n'est annoncée");
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
});

test("la mise à jour s'annonce, détail replié, sans recharger la page", async ({ page }) => {
  await page.evaluate(() => { (window as unknown as { marker: number }).marker = 1; });
  await deployNewVersion(page);
  const notice = page.getByTestId("update-notice");
  await expect(notice.getByText("Nouvelle mise à jour disponible")).toBeVisible();
  await expect(notice.getByText("Première nouveauté")).toHaveCount(0);
  await notice.getByRole("button", { name: "Voir plus" }).click();
  await expect(notice.getByText("Première nouveauté")).toBeVisible();
  await expect(notice.getByText("Déjà connue")).toHaveCount(0);
  await notice.getByRole("button", { name: "Plus tard" }).click();
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(1);

  await page.unroute("**/api/version");
  await page.getByRole("button", { name: "Recharger pour mettre à jour" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { marker?: number }).marker ?? null).catch(() => "…")).toBe(null);
  await expect(page.getByRole("button", { name: "Recharger pour mettre à jour" })).toHaveCount(0);
});

test("une saisie en cours survit, et recharger demande d'abord confirmation", async ({ page }) => {
  await page.getByRole("button", { name: /Nouveau client/ }).first().click();
  const field = page.getByRole("dialog").getByRole("textbox").first();
  await field.fill("Saisie en cours");
  await deployNewVersion(page);
  await expect(page.getByTestId("update-notice")).toBeAttached();
  await expect(field).toHaveValue("Saisie en cours");
  // La fenêtre couvre l'annonce : on la déclenche au clavier, comme au retour.
  await page.getByTestId("update-notice").getByRole("button", { name: "Recharger la page", includeHidden: true }).dispatchEvent("click");
  await expect(page.getByText("Quitter sans enregistrer ?")).toBeVisible();
  await page.getByRole("button", { name: "Continuer la saisie" }).click();
  await expect(page.getByText("Quitter sans enregistrer ?")).toHaveCount(0);
  await expect(field).toHaveValue("Saisie en cours");
});

test("site injoignable pendant la mise en ligne : la page reste en place", async ({ page }) => {
  await page.evaluate(() => { (window as unknown as { marker: number }).marker = 1; });
  await page.route("**/api/version", (route) => route.fulfill({ status: 502, body: "Bad gateway" }));
  let refreshed = false;
  // Les préchargements de liens (next-router-prefetch) ne sont pas un rafraîchissement.
  page.on("request", (request) => {
    const headers = request.headers();
    if (headers["rsc"] && !headers["next-router-prefetch"] && new URL(request.url()).pathname === "/dashboard/clients") refreshed = true;
  });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(1000);
  expect(refreshed).toBe(false);
  expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(1);
  await expect(page.getByTestId("update-notice")).toHaveCount(0);
});
