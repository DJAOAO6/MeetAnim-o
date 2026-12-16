import { config } from "dotenv";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";
import { DEFAULT_PUBLIC_THEME, THEME_PRESETS } from "../src/data/public-page";

config({ path: ".env.local" });

/**
 * Page de réservation « couverture » (décembre 2026) : bannière, liens
 * publics, thèmes. Chaque test remet le profil et la page publiée comme il
 * les a trouvés : la page de démonstration est partagée avec d'autres specs.
 */
const SLUG = "pauline-faucillon";

type Snapshot = {
  id: string;
  organizationId: string;
  website: string | null;
  facebook: string | null;
  instagram: string | null;
  linkedin: string | null;
  showSocialsPublicly: boolean;
  publicPagePublished: unknown;
  publicPagePublishedAt: Date | null;
};

let original: Snapshot;
let services: Array<{ id: string; active: boolean }> = [];

function sql() {
  return neon(process.env.DATABASE_URL!);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const rows = await sql()`SELECT id, "organizationId", website, facebook, instagram, linkedin, "showSocialsPublicly", "publicPagePublished", "publicPagePublishedAt" FROM "BusinessProfile" WHERE slug = ${SLUG}`;
  original = rows[0] as Snapshot;
  services = (await sql()`SELECT id, active FROM "Service" WHERE "organizationId" = ${original.organizationId}`) as Array<{ id: string; active: boolean }>;
});

test.afterEach(async () => {
  const db = sql();
  await db`UPDATE "BusinessProfile" SET website = ${original.website}, facebook = ${original.facebook}, instagram = ${original.instagram}, linkedin = ${original.linkedin}, "showSocialsPublicly" = ${original.showSocialsPublicly}, "publicPagePublished" = ${original.publicPagePublished === null ? null : JSON.stringify(original.publicPagePublished)}::jsonb, "publicPagePublishedAt" = ${original.publicPagePublishedAt} WHERE id = ${original.id}`;
  for (const service of services) await db`UPDATE "Service" SET active = ${service.active} WHERE id = ${service.id}`;
});

test("la bannière ne montre que les espèces des prestations actives", async ({ page }) => {
  const db = sql();
  await db`UPDATE "Service" SET active = (name = 'Ostéopathie équine') WHERE "organizationId" = ${original.organizationId}`;
  await page.goto(`/reserver/${SLUG}`);
  const cover = page.getByTestId("booking-cover");
  await expect(cover).toBeVisible({ timeout: 10000 });
  const species = await cover.locator("[data-species]").evaluateAll((nodes) => [...new Set(nodes.map((node) => node.getAttribute("data-species")))]);
  expect(species).toEqual(["Cheval"]);
});

test("un lien javascript: enregistré en base n'apparaît pas dans la page", async ({ request }) => {
  await sql()`UPDATE "BusinessProfile" SET facebook = 'javascript:alert(1002)', "showSocialsPublicly" = true WHERE id = ${original.id}`;
  const html = await (await request.get(`/reserver/${SLUG}`)).text();
  expect(html).not.toContain("javascript:alert(1002)");
});

test("réseaux masqués : aucune de leurs adresses dans le HTML reçu", async ({ request }) => {
  await sql()`UPDATE "BusinessProfile" SET website = 'https://site-masque-1002.fr', facebook = 'https://facebook.com/masque-1002', instagram = 'https://instagram.com/masque-1002', linkedin = 'https://linkedin.com/in/masque-1002', "showSocialsPublicly" = false WHERE id = ${original.id}`;
  const html = await (await request.get(`/reserver/${SLUG}`)).text();
  expect(html).toContain("<h1");
  expect(html).not.toContain("masque-1002");
});

test("un réseau vide n'a pas de bouton ; l'e-mail est un lien mailto:", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await sql()`UPDATE "BusinessProfile" SET facebook = 'https://facebook.com/pf-osteo-test', instagram = NULL, linkedin = '', "showSocialsPublicly" = true WHERE id = ${original.id}`;
  await page.goto(`/reserver/${SLUG}`);
  const header = page.locator("header").first();
  await expect(header.getByRole("link", { name: "Facebook (nouvel onglet)" }).filter({ visible: true })).toHaveCount(1);
  await expect(header.getByRole("link", { name: /Instagram/ })).toHaveCount(0);
  await expect(header.getByRole("link", { name: /LinkedIn/ })).toHaveCount(0);
  const email = header.getByRole("link", { name: "E-mail" }).filter({ visible: true });
  await expect(email).toHaveCount(1);
  await expect(email).toHaveAttribute("href", /^mailto:.+@.+/);
});

test("à 390 × 844, la première consultation est visible dès l'arrivée", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/reserver/${SLUG}`);
  await expect(page.getByRole("heading", { name: "Quelle consultation souhaitez-vous ?" })).toBeVisible({ timeout: 10000 });
  await expect(page.locator("button[aria-pressed]").first()).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("chaque thème publié change --theme-primary sur la page", async ({ page }) => {
  const defaultPrimary = THEME_PRESETS[0].primary.toLowerCase();
  for (const preset of THEME_PRESETS) {
    const published = { theme: { ...DEFAULT_PUBLIC_THEME, preset: preset.id }, sections: [] };
    await sql()`UPDATE "BusinessProfile" SET "publicPagePublished" = ${JSON.stringify(published)}::jsonb, "publicPagePublishedAt" = now() WHERE id = ${original.id}`;
    await page.goto(`/reserver/${SLUG}`);
    const primary = await page.locator("main").first().evaluate((main) => getComputedStyle(main).getPropertyValue("--theme-primary").trim().toLowerCase());
    expect(primary, `thème ${preset.name}`).toBe(preset.primary.toLowerCase());
    // Sauge et Lilas partagent leur couleur principale dans le catalogue :
    // chaque thème doit appliquer la sienne, et tous quittent celle par défaut.
    if (preset.id !== "1002-pattes") expect(primary, `thème ${preset.name}`).not.toBe(defaultPrimary);
  }
});

test("une ancienne configuration en #f2f3f4, sans preset, s'affiche en crème", async ({ page }) => {
  const { preset: _preset, ...legacyTheme } = DEFAULT_PUBLIC_THEME;
  void _preset;
  const published = { theme: { ...legacyTheme, backgroundColor: "#f2f3f4" }, sections: [] };
  await sql()`UPDATE "BusinessProfile" SET "publicPagePublished" = ${JSON.stringify(published)}::jsonb, "publicPagePublishedAt" = now() WHERE id = ${original.id}`;
  await page.goto(`/reserver/${SLUG}`);
  const main = page.locator("main").first();
  await expect(main).toBeVisible({ timeout: 10000 });
  expect(await main.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(250, 245, 237)");
});

test("axe : aucun défaut sérieux ou critique, pour les neuf thèmes, à 390 et 1440 px", async ({ page }) => {
  test.setTimeout(180000);
  const problems: string[] = [];
  for (const preset of THEME_PRESETS) {
    const published = { theme: { ...DEFAULT_PUBLIC_THEME, preset: preset.id }, sections: [] };
    await sql()`UPDATE "BusinessProfile" SET "publicPagePublished" = ${JSON.stringify(published)}::jsonb, "publicPagePublishedAt" = now() WHERE id = ${original.id}`;
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.goto(`/reserver/${SLUG}`);
      await expect(page.getByRole("heading", { name: "Quelle consultation souhaitez-vous ?" })).toBeVisible({ timeout: 10000 });
      // La carte (tuiles tierces) charge à part : on attend qu'elle soit posée.
      await page.waitForTimeout(500);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      for (const violation of results.violations.filter((item) => item.impact === "serious" || item.impact === "critical")) {
        problems.push(`${preset.name} à ${width} px : ${violation.id} — ${violation.nodes.slice(0, 3).map((node) => node.target.join(" ")).join(" | ")}`);
      }
    }
  }
  expect(problems, problems.join("\n")).toEqual([]);
});
