import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Recette du 2026-12-15 (QA-09) : une relance prévue il y a trois mois et
 * envoyée aujourd'hui se retrouve dans « Envoyés » avec la période par
 * défaut, « Ce mois-ci ».
 */
const stamp = Date.now();
const CLIENT = `e2e-qa09-client-${stamp}`;
const ANIMAL = `e2e-qa09-animal-${stamp}`;
const REMINDER = `e2e-qa09-relance-${stamp}`;

test.beforeAll(async () => {
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${CLIENT}, 'Lucie', ${`Envoi${stamp}`}, '0600000000', 'qa09@example.fr', 'Rouen', '1 rue Test', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${ANIMAL}, ${CLIENT}, 'Lambert', 'Chien', '', '', '', '', '', '', '', '', '', '', now())`;
  await sql`INSERT INTO "Reminder" (id, "clientId", "animalId", "lastConsultation", delay, "dueDate", status, "updatedAt")
    VALUES (${REMINDER}, ${CLIENT}, ${ANIMAL}, now() - interval '9 months', 'SIX_MONTHS', now() - interval '3 months', 'SENT', now())`;
});
test.afterAll(async () => {
  await sql`DELETE FROM "Client" WHERE id = ${CLIENT}`;
});

test("envoyée aujourd'hui, prévue il y a trois mois : visible dans Envoyés · Ce mois-ci", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/rappels", { waitUntil: "networkidle" });
  // Période par défaut : « Ce mois-ci ».
  await page.getByRole("tab", { name: /Envoyés/ }).click();
  await expect(page.getByText(`Lucie Envoi${stamp}`).first()).toBeVisible();
});
