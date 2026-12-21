import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Paramètres plus simples à comprendre (2026-12-21) : la valeur en place
 * d'abord, l'action ensuite, et une saisie jamais perdue.
 */
const EMAIL = "praticien-test@pf-osteo-animale.fr";
const ORGANIZATION = "org-1002-pattes";
let permissions: string[] = [];
let profile: { id: string; slug: string; practiceMode: string; cabinetInstructions: string | null };
let service: { id: string; name: string; suggestedReminder: string };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  permissions = ((await sql`SELECT permissions FROM "User" WHERE email = ${EMAIL}`)[0] as { permissions: string[] }).permissions;
  await sql`UPDATE "User" SET permissions = ARRAY['MANAGE_PUBLIC_SETTINGS'] WHERE email = ${EMAIL}`;
  [profile] = (await sql`SELECT id, slug, "practiceMode"::text AS "practiceMode", "cabinetInstructions" FROM "BusinessProfile" WHERE "organizationId" = ${ORGANIZATION}`) as Array<typeof profile>;
  [service] = (await sql`SELECT id, name, "suggestedReminder" FROM "Service" WHERE "organizationId" = ${ORGANIZATION} AND active ORDER BY name ASC LIMIT 1`) as Array<typeof service>;
});

test.afterAll(async () => {
  await sql`UPDATE "User" SET permissions = ${permissions} WHERE email = ${EMAIL}`;
  await sql`UPDATE "BusinessProfile" SET slug = ${profile.slug}, "practiceMode" = ${profile.practiceMode}::"PracticeMode", "cabinetInstructions" = ${profile.cabinetInstructions} WHERE id = ${profile.id}`;
  await sql`UPDATE "Service" SET "suggestedReminder" = ${service.suggestedReminder} WHERE id = ${service.id}`;
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("« Copier le lien » copie l'adresse enregistrée, jamais celle en cours de saisie", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/dashboard/parametres?tab=public", { waitUntil: "networkidle" });
  const section = page.getByTestId("settings-public-profile");
  await section.getByRole("button", { name: "Modifier le lien" }).click();
  await section.locator("#public-slug").fill("adresse-pas-enregistree");
  await section.getByRole("button", { name: /Copier le lien/ }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`/reserver/${profile.slug}`);
});

test("changer de rubrique avec une saisie en attente demande confirmation", async ({ page }) => {
  await page.goto("/dashboard/parametres?tab=public", { waitUntil: "networkidle" });
  const section = page.getByTestId("settings-public-profile");
  await section.getByRole("button", { name: "Modifier les textes" }).click();
  await section.getByLabel("Phrase d’accroche").fill("Saisie en attente");
  await expect(section.getByTestId("public-dirty-status")).toHaveText("1 modification non enregistrée");

  await page.getByRole("navigation", { name: "Sections des paramètres" }).getByRole("link", { name: "Rappels" }).click();
  const question = page.getByRole("dialog", { name: "Quitter sans enregistrer ?" });
  await question.getByRole("button", { name: "Continuer la saisie" }).click();
  await expect(section.getByLabel("Phrase d’accroche")).toHaveValue("Saisie en attente");
});

test("une coupure de réseau pendant l'enregistrement garde la saisie d'une prestation", async ({ page }) => {
  await page.goto("/dashboard/parametres?tab=services", { waitUntil: "networkidle" });
  await page.getByTestId("services-table").getByRole("button", { name: `Modifier : ${service.name}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Modifier la prestation" });
  await dialog.getByLabel("Description courte").fill("Texte à ne pas perdre");
  await page.route("**/dashboard/parametres**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await dialog.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText(/Votre saisie est gardée/)).toBeVisible();
  await expect(dialog.getByLabel("Description courte")).toHaveValue("Texte à ne pas perdre");
});

test("une prestation suit le délai général des relances, et « Rappels » le dit", async ({ page }) => {
  await sql`UPDATE "Service" SET "suggestedReminder" = '3 mois' WHERE id = ${service.id}`;
  await page.goto("/dashboard/parametres?tab=reminders", { waitUntil: "networkidle" });
  const inheritance = page.getByTestId("follow-up-inheritance");
  await expect(inheritance).toContainText(`${service.name} : première relance à 3 mois`);

  await inheritance.getByRole("button", { name: "Régler une prestation à part" }).click();
  await page.getByTestId("services-table").getByRole("button", { name: `Modifier : ${service.name}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Modifier la prestation" });
  if (!(await dialog.getByLabel(/^Relance après la séance/).isVisible())) await dialog.getByRole("button", { name: /Plus d’options/ }).click();
  await dialog.getByLabel(/^Relance après la séance/).selectOption("Délai général");
  await dialog.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Prestation modifiée")).toBeVisible();
  expect((await sql`SELECT "suggestedReminder" FROM "Service" WHERE id = ${service.id}`)[0].suggestedReminder).toBe("Délai général");

  await page.getByRole("navigation", { name: "Sections des paramètres" }).getByRole("link", { name: "Rappels" }).click();
  await expect(page.getByTestId("follow-up-inheritance")).not.toContainText(service.name);
});

test("les informations d'accès : résumé, modification, relecture après rechargement", async ({ page }) => {
  await sql`UPDATE "BusinessProfile" SET "practiceMode" = 'BOTH' WHERE id = ${profile.id}`;
  await page.goto("/dashboard/parametres?tab=cabinet", { waitUntil: "networkidle" });
  const section = page.getByTestId("settings-profile");
  await section.getByRole("button", { name: "Modifier les informations d’accès" }).click();
  await section.getByLabel("Instructions d’accès").fill("Interphone E2E");
  await section.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page.getByText("Profil enregistré et visible sur votre page publique")).toBeVisible();
  await page.reload({ waitUntil: "networkidle" });
  await expect(section.getByTestId("access-summary")).toContainText("Interphone E2E");

  // Passer au domicile masque le groupe sans effacer ce qu'il contient.
  await section.getByRole("button", { name: /À domicile uniquement/ }).click();
  await expect(section.getByTestId("access-summary")).toHaveCount(0);
  await section.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page.getByTestId("profile-dirty-status")).toHaveText("");
  expect((await sql`SELECT "cabinetInstructions" FROM "BusinessProfile" WHERE id = ${profile.id}`)[0].cabinetInstructions).toBe("Interphone E2E");
  await sql`UPDATE "BusinessProfile" SET "practiceMode" = ${profile.practiceMode}::"PracticeMode" WHERE id = ${profile.id}`;
});
