import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Refonte de l'accueil (maquettes validées par Loïc le 2026-12-08).
 * Captures dans test-results/accueil.
 */
const shot = (name: string) => ({ path: `test-results/accueil/${name}.png` });

test.describe("phase 3 — disponibilités selon l'heure", () => {
  test.describe.configure({ mode: "serial" });
  let original: { cabinetAvailable: boolean; homeAvailable: boolean; practiceMode: string } | undefined;

  test.beforeAll(async () => {
    const [row] = await sql`SELECT "cabinetAvailable", "homeAvailable", "practiceMode" FROM "BusinessProfile" WHERE "organizationId" = 'org-1002-pattes'`;
    original = row as typeof original;
    await sql`UPDATE "BusinessProfile" SET "cabinetAvailable" = true, "homeAvailable" = true, "practiceMode" = 'BOTH' WHERE "organizationId" = 'org-1002-pattes'`;
  });

  test.afterAll(async () => {
    if (!original) return;
    await sql`UPDATE "BusinessProfile" SET "cabinetAvailable" = ${original.cabinetAvailable}, "homeAvailable" = ${original.homeAvailable}, "practiceMode" = ${original.practiceMode} WHERE "organizationId" = 'org-1002-pattes'`;
  });

  for (const [hourOfDay, expected, label] of [
    [6, /Commence à \d{1,2}h\d{2}|Pas de consultation aujourd’hui/, "matin"],
    [10, /En consultation jusqu’à \d{1,2}h\d{2}|Commence à|Pause, reprise à|Pas de consultation aujourd’hui/, "journee"],
    [23, /Journée terminée|Pas de consultation aujourd’hui/, "soir"],
  ] as const) {
    test(`à ${hourOfDay} h : ${label}`, async ({ page }) => {
      const at = new Date();
      at.setHours(hourOfDay, 0, 0, 0);
      await page.clock.setFixedTime(at);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/dashboard", { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Bonjour \S+$/);
      const card = page.getByTestId("dashboard-availability");
      for (const mode of ["cabinet", "home"]) {
        const tile = card.locator(`li[data-mode='${mode}']`);
        await expect(tile).toContainText(expected);
        await expect(tile).not.toContainText(/Ouvert|Fermé/);
      }
      await expect(card.getByRole("button", { name: "Gérer les disponibilités" })).toBeVisible();
      await card.screenshot(shot(`dispos-${label}-1440`));
      if (hourOfDay === 10) {
        await page.setViewportSize({ width: 390, height: 844 });
        const manage = card.getByRole("button", { name: "Gérer les disponibilités" });
        await expect(manage.getByText("Gérer", { exact: true })).toBeVisible();
        await expect(manage.getByText("Gérer les disponibilités", { exact: true })).toBeHidden();
        await card.screenshot(shot("dispos-journee-390"));
      }
    });
  }
});

test.describe("phase 4 — planning du jour", () => {
  test.describe.configure({ mode: "serial" });
  const ids = ["e2e-accueil-p4-passe", "e2e-accueil-p4-prochain", "e2e-accueil-p4-suivant"];
  const now = new Date();
  const TODAY = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  test.beforeAll(async () => {
    await sql`DELETE FROM "Appointment" WHERE id = ANY(${ids})`;
    // Très tôt le matin : avant tout rendez-vous des données de test.
    await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientName", "animalName", "serviceName", mode, location, price, status, notes, "updatedAt")
      VALUES (${ids[0]}, ${`${TODAY}T00:00:00.000Z`}, '06:00', 30, 'Paul Passé', 'Aube', 'Ostéopathie canine', 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now())`;
    await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientName", "animalName", "serviceName", mode, location, city, latitude, longitude, price, status, notes, "updatedAt")
      VALUES (${ids[1]}, ${`${TODAY}T00:00:00.000Z`}, '07:00', 30, 'Prune Prochaine', 'Brume', 'Massage canin', 'DOMICILE', '1 rue du Gros-Horloge, 76000 Rouen', 'Rouen', 49.4404, 1.0939, 60, 'CONFIRMED', '', now())`;
    await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientName", "animalName", "serviceName", mode, location, city, latitude, longitude, price, status, notes, "updatedAt")
      VALUES (${ids[2]}, ${`${TODAY}T00:00:00.000Z`}, '07:45', 30, 'Simon Suivant', 'Cirrus', 'Massage canin', 'DOMICILE', '2 place de la Liberté, 76230 Bois-Guillaume', 'Bois-Guillaume', 49.4625, 1.1205, 60, 'CONFIRMED', '', now())`;
  });

  test.afterAll(async () => {
    await sql`DELETE FROM "Appointment" WHERE id = ANY(${ids})`;
  });

  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    test(`prochain en avant, passé grisé, route estimée (${width}px)`, async ({ page }) => {
      const at = new Date();
      at.setHours(6, 40, 0, 0);
      await page.clock.setFixedTime(at);
      await page.setViewportSize({ width, height });
      await page.goto("/dashboard", { waitUntil: "networkidle" });
      const past = page.getByRole("button", { name: /Voir le rendez-vous de Aube/ });
      await expect(past).toHaveAttribute("data-past", "true");
      const next = page.getByRole("button", { name: /Voir le rendez-vous de Brume/ });
      await expect(next).toHaveAttribute("data-highlighted", "true");
      await expect(next).toContainText("Dans 20 min");
      await expect(next).toContainText("Rouen");
      const following = page.getByRole("button", { name: /Voir le rendez-vous de Cirrus/ });
      await expect(following).toContainText(/Bois-Guillaume · ≈ \d+ min de route/);
      await expect(following).not.toHaveAttribute("data-highlighted", "true");
      await expect(page.getByRole("button", { name: "Nouveau rendez-vous", exact: true }).first()).toBeVisible();
      await next.scrollIntoViewIfNeeded();
      await page.screenshot(shot(`planning-${width}`));
    });
  }

  test("« Nouveau rendez-vous » ouvre le formulaire", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Nouveau rendez-vous" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});
