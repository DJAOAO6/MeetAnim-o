import { config } from "dotenv";
import { expect, test, type Page } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * Lot finitions (cahier V3, jalon 6). Captures dans test-results/lot5.
 */
const shot = (name: string) => ({ path: `test-results/lot5/${name}.png` });

async function useTheme(page: Page, mode: "light" | "dark", palette: "1002pattes" | "classic") {
  await page.addInitScript(([themeMode, themePalette]) => {
    localStorage.setItem("1002pattes-dashboard-theme-v2", JSON.stringify({ mode: themeMode, palette: themePalette }));
  }, [mode, palette] as const);
}

/** Couleur du voile : la couche plein écran derrière la fenêtre ouverte. */
async function veilColor(page: Page): Promise<{ r: number; g: number; b: number }> {
  return page.getByRole("dialog").first().evaluate((dialog) => {
    let element: HTMLElement | null = dialog as HTMLElement;
    while (element && !(getComputedStyle(element).position === "fixed" && element.getBoundingClientRect().width >= window.innerWidth - 1)) element = element.parentElement;
    const probe = document.createElement("canvas").getContext("2d")!;
    probe.fillStyle = element ? getComputedStyle(element).backgroundColor : "transparent";
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    return { r, g, b };
  });
}

for (const palette of ["1002pattes", "classic"] as const) {
  for (const mode of ["light", "dark"] as const) {
    test(`A32 — voile sombre et neutre (${palette}, ${mode})`, async ({ page }) => {
      await useTheme(page, mode, palette);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
      await expect(page.locator("[data-dashboard-theme]").first()).toHaveAttribute("data-theme", mode);
      await page.getByRole("button", { name: "Nouveau rendez-vous" }).first().click();
      await expect(page.getByRole("dialog").first()).toBeVisible();
      const { r, g, b } = await veilColor(page);
      // Le voile assombrit : jamais une couleur claire, quel que soit le thème.
      expect(Math.max(r, g, b), `voile ${r},${g},${b}`).toBeLessThan(40);
      await page.waitForTimeout(300);
      await page.screenshot(shot(`a32-voile-${palette}-${mode}`));
    });
  }
}

// Le logo est en haut du menu latéral : sur une barre foncée (Émeraude,
// mode sombre), la variante au mot « pattes » crème.
for (const [palette, mode, expected] of [["1002pattes", "light", "1002-pattes-logo.png"], ["1002pattes", "dark", "1002-pattes-logo-sombre.png"], ["classic", "light", "1002-pattes-logo-sombre.png"], ["classic", "dark", "1002-pattes-logo-sombre.png"]] as const) {
  test(`A32 — logo de la barre latérale (${palette}, ${mode})`, async ({ page }) => {
    await useTheme(page, mode, palette);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    const plate = page.locator(".logo-plate").filter({ visible: true }).first();
    const shown = plate.locator("img").filter({ visible: true });
    await expect(shown).toHaveCount(1);
    expect(decodeURIComponent((await shown.getAttribute("src")) ?? "")).toContain(expected);
    if (expected.includes("sombre")) {
      // Plus de rectangle crème autour du logo sur une barre foncée.
      expect(await plate.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    }
    await plate.screenshot(shot(`a32-logo-${palette}-${mode}`));
  });
}

/** Captures de l'existant pour les maquettes du lot 5 (CAPTURE_AVANT=1). */
const pages: Array<[string, string]> = [
  ["admin", "/dashboard/parametres/administration"], ["compte", "/dashboard/parametres/compte"], ["plateforme", "/plateforme"],
  ["cabinet", "/dashboard/parametres?tab=cabinet"], ["dispos", "/dashboard/parametres?tab=availability"], ["rappels", "/dashboard/parametres?tab=reminders"],
  ["prestations", "/dashboard/parametres?tab=services"], ["apparence", "/dashboard/parametres?tab=appearance"], ["menu", "/dashboard/parametres?tab=navigation"],
];
for (const [name, path] of pages) for (const [w, h] of [[1440, 900], [390, 844]]) {
  test(`capture ${name} ${w}`, async ({ page }) => {
    test.skip(!process.env.CAPTURE_AVANT, "captures « avant » des maquettes, à la demande");
    await page.setViewportSize({ width: w, height: h });
    await page.goto(path, { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `test-results/lot5-avant/${name}-${w}.png`, fullPage: true });
  });
}
test("capture login", async ({ browser }) => {
  test.skip(!process.env.CAPTURE_AVANT, "captures « avant » des maquettes, à la demande");
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto(`${process.env.E2E_BASE_URL ?? "http://localhost:3100"}/login`, { waitUntil: "networkidle" });
    await page.screenshot({ path: `test-results/lot5-avant/login-${w}.png`, fullPage: true });
    await ctx.close();
  }
});


// Le compte de test n'a pas le droit de modifier les paramètres publics : il
// le reçoit le temps des tests A22 et A24, puis retrouve ses droits.
test.describe("A22, A24 — réglages modifiables", () => {
  const sql = neon(process.env.DATABASE_URL!);
  const EMAIL = "praticien-test@pf-osteo-animale.fr";
  let permissions: string[] | null = null;
  test.describe.configure({ mode: "serial" });
  test.beforeAll(async () => {
    const [row] = await sql`SELECT permissions FROM "User" WHERE email = ${EMAIL}`;
    permissions = (row as { permissions: string[] }).permissions;
    await sql`UPDATE "User" SET permissions = ARRAY['MANAGE_PUBLIC_SETTINGS'] WHERE email = ${EMAIL}`;
  });
  test.afterAll(async () => {
    if (permissions) await sql`UPDATE "User" SET permissions = ${permissions} WHERE email = ${EMAIL}`;
  });

test("A22 — Mon cabinet : sections, sommaire et barre d’enregistrement", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/parametres?tab=cabinet", { waitUntil: "networkidle" });
  const profile = page.getByTestId("settings-profile");
  for (const title of ["Vous", "Secteur et mode d’exercice"]) {
    await expect(profile.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
  const toc = profile.getByRole("navigation", { name: "Sur cette page" });
  await expect(toc).toBeVisible();

  const status = profile.getByTestId("profile-dirty-status");
  await expect(status).toHaveText("");
  await expect(profile.getByRole("button", { name: "Annuler" })).toHaveCount(0);

  const firstName = profile.getByLabel("Prénom");
  const before = await firstName.inputValue();
  await firstName.fill(`${before}x`);
  await profile.getByLabel("Nom de l’entreprise").fill("Entreprise de test");
  await expect(status).toHaveText("2 modifications non enregistrées");
  await page.screenshot(shot("a22-cabinet-modifie"));

  await profile.getByRole("button", { name: "Annuler" }).click();
  await expect(firstName).toHaveValue(before);
  await expect(status).toHaveText("");

  // La présentation est passée dans « Présentation et lien » (2026-12-19).
  await toc.getByRole("link", { name: "Secteur et mode d’exercice" }).click();
  await expect(profile.getByRole("heading", { name: "Secteur et mode d’exercice", exact: true })).toBeInViewport();
});

test("A22 — Mon cabinet sur téléphone : la barre reste au-dessus de la barre du bas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/parametres?tab=cabinet", { waitUntil: "networkidle" });
  const profile = page.getByTestId("settings-profile");
  await profile.getByLabel("Prénom").fill("Paulinex");
  await expect(profile.getByTestId("profile-dirty-status")).toHaveText("1 modification non enregistrée");
  await expect(profile.getByRole("button", { name: "Enregistrer les modifications" })).toBeInViewport();
  await page.screenshot(shot("a22-cabinet-telephone"));
});

  test("A24 — Apparence : quatre groupes, aperçu qui suit, Annuler", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard/parametres?tab=appearance", { waitUntil: "networkidle" });
    for (const title of ["Couleurs", "Affichage", "Navigation", "Effets"]) {
      await expect(page.getByRole("region", { name: title })).toBeVisible();
    }
    const preview = page.getByTestId("appearance-preview");
    await expect(preview).toHaveAttribute("data-theme", "light");
    await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: "Sombre" }).click();
    await expect(preview).toHaveAttribute("data-theme", "dark");
    await expect(page.getByText("Modifications non enregistrées")).toBeVisible();
    await page.screenshot({ path: "test-results/lot5/a24-apparence.png" });
    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(preview).toHaveAttribute("data-theme", "light");
    await expect(page.getByText("Modifications non enregistrées")).toHaveCount(0);
  });
});

test("A13 — Connexion : écran partagé, erreur sous le mot de passe, adresse gardée", async ({ browser }) => {
  for (const [w, h] of [[1440, 900], [390, 844]] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto(`${process.env.E2E_BASE_URL ?? "http://localhost:3100"}/login`, { waitUntil: "networkidle" });
    await expect(page.getByRole("region", { name: "1002 Pattes" })).toBeVisible({ visible: w >= 1024 });
    await page.getByLabel("Adresse e-mail").fill("inconnu-a13@exemple.fr");
    await page.getByLabel("Mot de passe", { exact: true }).fill("pas-le-bon");
    await page.getByRole("button", { name: "Se connecter" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "mot de passe incorrect" });
    await expect(alert).toBeVisible();
    await expect(page.getByLabel("Adresse e-mail")).toHaveValue("inconnu-a13@exemple.fr");
    await expect(page.getByLabel("Adresse e-mail")).toHaveAttribute("aria-describedby", "login-error");
    await page.screenshot({ path: `test-results/lot5/a13-connexion-${w}.png` });
    await ctx.close();
  }
});
