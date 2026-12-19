import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";
import { config } from "dotenv";
import { BASE_URL } from "./helpers/base-url";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Relances après séance (2026-12) : une relance échue part seule par e-mail,
 * une seule fois ; celle d'un animal qui a repris rendez-vous passe à
 * « RDV pris » sans rien envoyer. Sans Mailjet, aucun e-mail ne quitte le poste.
 */
const secret = process.env.CRON_SECRET ?? "e2e-cron-local";
const ORG = "org-1002-pattes";
const ID = `e2e-relauto-${Date.now()}`;

async function runJobs() {
  const response = await fetch(`${BASE_URL}/api/cron/daily?organization=${ORG}`, { headers: { Authorization: `Bearer ${secret}` } });
  expect(response.status).toBe(200);
}

test("une relance échue part seule, une fois ; un animal revu n'est plus relancé", async () => {
  const [profile] = await sql`SELECT id, "reminderSettings" FROM "BusinessProfile" WHERE "organizationId" = ${ORG} LIMIT 1`;
  const previous = profile.reminderSettings;
  const rules = [{ id: "e2e-6", amount: 6, unit: "mois", message: "Bonjour [Prénom], il est temps de revoir [Animal]." }];
  await sql`UPDATE "BusinessProfile" SET "reminderSettings" = ${JSON.stringify({ ...(previous ?? {}), followUpRules: rules, followUpAutoSend: true, followUpAutoSince: "2026-01-01T00:00:00.000Z" })}::jsonb WHERE id = ${profile.id}`;
  try {
    await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt", "organizationId") VALUES (${ID}, 'Relance', 'AutoE2E', '0600000000', 'relance-auto-e2e@example.fr', 'Rouen', '1 rue Test', now(), ${ORG})`;
    for (const name of ["Seul", "Revu"]) {
      await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt", "organizationId") VALUES (${`${ID}-${name}`}, ${ID}, ${name}, 'Chien', '', '', '', '', '', '', '', '', '', '', now(), ${ORG})`;
      await sql`INSERT INTO "Reminder" (id, "clientId", "animalId", "lastConsultation", delay, "dueDate", status, "updatedAt", "organizationId") VALUES (${`${ID}-r-${name}`}, ${ID}, ${`${ID}-${name}`}, now() - interval '6 months', 'SIX_MONTHS', now() - interval '1 day', 'DUE', now(), ${ORG})`;
    }
    // « Revu » a repris rendez-vous la semaine prochaine.
    await sql`INSERT INTO "Appointment" (id, "clientId", "animalId", "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, "createdAt", "updatedAt", "organizationId")
      VALUES (${`${ID}-rdv`}, ${ID}, ${`${ID}-Revu`}, 'Relance AutoE2E', 'Revu', 'Ostéopathie', (now() + interval '7 days')::date, '10:00', 45, 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now(), ${ORG})`;

    await runJobs();
    await runJobs();

    const rows = await sql`SELECT id, status FROM "Reminder" WHERE "clientId" = ${ID} ORDER BY id`;
    const status = Object.fromEntries(rows.map((row) => [row.id as string, row.status as string]));
    expect(status[`${ID}-r-Seul`]).toBe("SENT");
    expect(status[`${ID}-r-Revu`]).toBe("BOOKED");
    const sent = await sql`SELECT key, "sentAt" FROM "SentNotification" WHERE kind = 'FOLLOW_UP' AND key LIKE ${`${ID}%`}`;
    expect(sent.map((row) => row.key)).toEqual([`${ID}-r-Seul`]);
    expect(sent[0].sentAt).not.toBeNull();
  } finally {
    await sql`DELETE FROM "SentNotification" WHERE kind = 'FOLLOW_UP' AND key LIKE ${`${ID}%`}`;
    await sql`DELETE FROM "Appointment" WHERE "clientId" = ${ID}`;
    await sql`DELETE FROM "Reminder" WHERE "clientId" = ${ID}`;
    await sql`DELETE FROM "Animal" WHERE "clientId" = ${ID}`;
    await sql`DELETE FROM "Client" WHERE id = ${ID}`;
    await sql`UPDATE "BusinessProfile" SET "reminderSettings" = ${previous === null ? null : JSON.stringify(previous)}::jsonb WHERE id = ${profile.id}`;
  }
});
