import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * Refonte page publique de réservation, étape 1 : nouvel onglet Paramètres
 * "Profil public" (tagline, réseaux, infos pratiques, bascules d'affichage).
 */

const testEmail = "praticien-test@pf-osteo-animale.fr";
const testTagline = "Ostéopathe animalier diplômée et certifiée — E2E";

type PublicProfileRow = { id: string; tagline: string | null; cabinetName: string | null; bio: string; acceptedPayments: string | null; paymentMethods: string[]; showPhonePublicly: boolean };

let originalProfile: PublicProfileRow | null = null;
let originalPermissions: string[] | null = null;

async function grantPermission() {
  const sql = neon(process.env.DATABASE_URL!);
  const [user] = await sql`SELECT permissions FROM "User" WHERE email = ${testEmail}`;
  originalPermissions = (user?.permissions as string[] | undefined) ?? null;
  await sql`UPDATE "User" SET permissions = ARRAY['MANAGE_PUBLIC_SETTINGS'] WHERE email = ${testEmail}`;
}

// Rétablit les permissions d'avant le test : les vider retirait au compte de
// démonstration le droit de modifier ses paramètres publics.
async function restorePermission() {
  if (!originalPermissions) return;
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "User" SET permissions = ${originalPermissions} WHERE email = ${testEmail}`;
}

test.describe("Paramètres — onglet Profil public", () => {
  test.beforeAll(async () => {
    await grantPermission();
    const sql = neon(process.env.DATABASE_URL!);
    const [row] = await sql`SELECT id, tagline, "cabinetName", bio, "acceptedPayments", "paymentMethods", "showPhonePublicly" FROM "BusinessProfile" LIMIT 1`;
    originalProfile = (row as PublicProfileRow | undefined) ?? null;
  });

  test.afterAll(async () => {
    if (originalProfile) {
      const sql = neon(process.env.DATABASE_URL!);
      await sql`UPDATE "BusinessProfile" SET tagline = ${originalProfile.tagline}, "cabinetName" = ${originalProfile.cabinetName}, bio = ${originalProfile.bio}, "acceptedPayments" = ${originalProfile.acceptedPayments}, "paymentMethods" = ${originalProfile.paymentMethods}, "showPhonePublicly" = ${originalProfile.showPhonePublicly} WHERE id = ${originalProfile.id}`;
    }
    await restorePermission();
  });

  // Session partagée (projet chromium-connecte, tests/auth.setup.ts) : se
  // reconnecter à chaque test épuisait la limite de connexions du serveur.
  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard/parametres?tab=public");
    await page.waitForTimeout(600);
  });

  test("modifier la phrase d'accroche, la présentation, les paiements et une bascule d'affichage persiste réellement en base", async ({ page }) => {
    // « Profil public » est dans l'onglet « Infos publiques » (séparé de
    // « Mon cabinet » en décembre 2026), repéré par sa section.
    const section = page.getByTestId("settings-public-profile");

    // Textes et paiements : un résumé, ouvert à la demande (2026-12-21).
    await section.getByRole("button", { name: "Modifier les textes" }).click();
    await page.getByLabel("Phrase d’accroche").fill(testTagline);
    // Le nom du cabinet est passé dans « Mon cabinet », la présentation ici (2026-12-19).
    await section.getByRole("textbox", { name: /^Présentation/ }).fill("Présentation E2E");
    // Cases à cocher et phrase libre (2026-12-21) : une case est décochée puis recochée.
    await section.getByRole("button", { name: "Choisir les moyens de paiement" }).click();
    const payments = section.getByRole("group", { name: "Moyens de paiement acceptés" });
    for (const box of await payments.getByRole("checkbox").all()) await box.uncheck({ force: true });
    await payments.getByRole("checkbox", { name: "Chèque" }).check({ force: true });
    await payments.getByRole("checkbox", { name: "Espèces" }).check({ force: true });
    await section.getByLabel("Votre précision sur le paiement").fill("Je n’accepte pas la carte bancaire");
    await page.getByRole("switch", { name: "Afficher mon téléphone" }).click();

    await section.getByRole("button", { name: "Enregistrer les informations publiques" }).click();
    await expect(page.getByText("Informations publiques enregistrées et visibles sur votre page de réservation")).toBeVisible({ timeout: 10000 });

    const sql = neon(process.env.DATABASE_URL!);
    const [row] = await sql`SELECT slug, tagline, bio, "acceptedPayments", "paymentMethods", "showPhonePublicly" FROM "BusinessProfile" WHERE id = ${originalProfile!.id}`;
    expect(row.tagline).toBe(testTagline);
    expect(row.bio).toBe("Présentation E2E");
    expect(row.acceptedPayments).toBe("Je n’accepte pas la carte bancaire");
    expect(row.paymentMethods).toEqual(["cash", "cheque"]);

    // Ce que voit le client : les moyens cochés et la phrase, dans « Infos pratiques ».
    await page.goto(`/reserver/${row.slug}`);
    await expect(page.getByText("Moyens de paiement", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Chèque", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Virement", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Je n’accepte pas la carte bancaire").first()).toBeVisible();
    expect(row.showPhonePublicly).toBe(!originalProfile!.showPhonePublicly);
  });
});
