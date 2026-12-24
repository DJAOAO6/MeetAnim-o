import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * Refonte page publique de réservation, étape 3 : badges dynamiques,
 * bascules d'affichage, copier l'adresse, lien itinéraire, non-régression
 * du tunnel de réservation lui-même.
 */

type ProfileRow = {
  id: string;
  slug: string;
  tagline: string | null;
  showAddressPublicly: boolean;
  showHoursPublicly: boolean;
  showPhonePublicly: boolean;
};

let original: ProfileRow | null = null;

async function loadOriginal(): Promise<ProfileRow> {
  const sql = neon(process.env.DATABASE_URL!);
  const [row] = await sql`SELECT id, slug, tagline, "showAddressPublicly", "showHoursPublicly", "showPhonePublicly" FROM "BusinessProfile" LIMIT 1`;
  return row as ProfileRow;
}

async function restoreOriginal() {
  if (!original) return;
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "BusinessProfile" SET tagline = ${original.tagline}, "showAddressPublicly" = ${original.showAddressPublicly}, "showHoursPublicly" = ${original.showHoursPublicly}, "showPhonePublicly" = ${original.showPhonePublicly} WHERE id = ${original.id}`;
}

test.describe("Page publique de réservation — profil professionnel", () => {
  test.beforeAll(async () => {
    original = await loadOriginal();
    // Carte et lien d'itinéraire n'apparaissent qu'avec des coordonnées. Un
    // profil fraîchement créé n'en a pas : elles viennent du géocodage de
    // l'adresse, un appel externe que les tests ne déclenchent pas. On les
    // pose donc ici (place du Vieux-Marché, Rouen) plutôt que de dépendre
    // d'un rattrapage lancé à la main sur la base.
    const sql = neon(process.env.DATABASE_URL!);
    await sql`UPDATE "BusinessProfile" SET latitude = COALESCE(latitude, 49.4404), longitude = COALESCE(longitude, 1.0939) WHERE id = ${original.id}`;
  });
  test.afterAll(restoreOriginal);

  test("affiche le lieu de consultation, l'adresse avec carte, les horaires réels, et le tunnel reste accessible", async ({ page }) => {
    await page.goto(`/reserver/${original!.slug}`);

    await expect(page.locator("h1")).toBeVisible({ timeout: 10000 });
    await expect(page.locator("h1")).not.toBeEmpty();
    // Où il reçoit, en une ligne sous le nom (plus de pastilles depuis la
    // refonte de décembre 2026).
    await expect(page.locator("header").first()).toContainText(/cabinet/i);
    await expect(page.getByRole("heading", { name: "Adresse du cabinet" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Horaires" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Voir l’itinéraire" })).toHaveAttribute("href", /google\.com\/maps/);

    // Le tunnel de réservation reste utilisable à côté de la nouvelle sidebar.
    await expect(page.getByRole("heading", { name: "Quelle consultation souhaitez-vous ?" })).toBeVisible();
  });

  test("horaires différents au cabinet et à domicile : chacun avec son icône", async ({ page }) => {
    const sql = neon(process.env.DATABASE_URL!);
    const [saved] = await sql`SELECT availability, "practiceMode"::text AS mode, "cabinetAvailable", "homeAvailable" FROM "BusinessProfile" WHERE id = ${original!.id}`;
    const days = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"].map((label, index) => ({
      id: label, label, enabled: index < 6,
      slots: index === 6 ? [] : [
        { id: `${label}-d`, start: index === 5 ? "09:00" : "08:00", end: index === 5 ? "16:00" : "19:00", cabinet: false, home: true },
        ...(index === 0 ? [] : [{ id: `${label}-c`, start: "10:00", end: "19:00", cabinet: true, home: false }]),
      ],
    }));
    await sql`UPDATE "BusinessProfile" SET availability = ${JSON.stringify({ ...(saved.availability as object | null), days })}::jsonb, "practiceMode" = 'BOTH', "cabinetAvailable" = true, "homeAvailable" = true WHERE id = ${original!.id}`;
    try {
      await page.goto(`/reserver/${original!.slug}`);
      const card = page.getByRole("heading", { name: "Horaires" }).locator("..");
      await expect(card.locator('[data-hours-place="cabinet"]').first(), "une icône par lieu (retour de Pauline, 2026-12-24)").toBeVisible();
      await expect(card.locator('[data-hours-place="home"]').first()).toBeVisible();
      await expect(card.getByRole("listitem").filter({ hasText: "Mardi" }), "le lecteur d'écran a les deux lieux").toHaveText("Mardi : au cabinet 10:00 – 19:00, à domicile 08:00 – 19:00");
      await expect(card.getByText("Mardi au samedi")).toBeVisible();
      if (process.env.SHOTS) {
        await card.screenshot({ path: `${process.env.SHOTS}/horaires-1280.png` });
        await page.setViewportSize({ width: 390, height: 844 });
        await card.scrollIntoViewIfNeeded();
        await card.screenshot({ path: `${process.env.SHOTS}/horaires-390.png` });
      }
    } finally {
      await sql`UPDATE "BusinessProfile" SET availability = ${saved.availability === null ? null : JSON.stringify(saved.availability)}::jsonb, "practiceMode" = ${saved.mode}::"PracticeMode", "cabinetAvailable" = ${saved.cabinetAvailable}, "homeAvailable" = ${saved.homeAvailable} WHERE id = ${original!.id}`;
    }
  });

  test("copier l'adresse affiche un retour visuel", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(`/reserver/${original!.slug}`);

    await page.getByRole("button", { name: "Copier l’adresse" }).click();
    await expect(page.getByText("Adresse copiée")).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Adresse copiée" })).toBeVisible();
  });

  test("désactiver une bascule d'affichage masque bien l'information correspondante sur la page publique", async ({ page }) => {
    const sql = neon(process.env.DATABASE_URL!);
    await sql`UPDATE "BusinessProfile" SET "showAddressPublicly" = false, "showHoursPublicly" = false WHERE id = ${original!.id}`;

    await page.goto(`/reserver/${original!.slug}`);

    await expect(page.getByRole("heading", { name: "Adresse du cabinet" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Horaires" })).toHaveCount(0);
    // Le reste du profil (lieu de consultation, prestations) reste affiché normalement.
    await expect(page.locator("header").first()).toContainText(/cabinet/i);
  });
});
