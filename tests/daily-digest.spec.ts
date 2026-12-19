import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";
import { config } from "dotenv";
import { BASE_URL } from "./helpers/base-url";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Récap du lendemain envoyé le soir au professionnel (2026-12).
 *
 * La tâche est déclenchée comme le fait le planificateur. On vérifie en base
 * (SentNotification) que le récap du lendemain est parti une seule fois,
 * même si la tâche tourne de nouveau. Aucun e-mail ne quitte le poste : sans
 * Mailjet, il est écrit dans les journaux du serveur de test.
 *
 * L'envoi n'a lieu qu'après l'heure choisie (17 h au plus tôt) : avant, le
 * test est ignoré plutôt que faussement rouge.
 */
const secret = process.env.CRON_SECRET ?? "e2e-cron-local";
const ORG = "org-1002-pattes";
const MARKER = "E2E-Recap";

function paris(daysAhead = 0) {
  const at = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(at).map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

async function runJobs() {
  const response = await fetch(`${BASE_URL}/api/cron/daily`, { headers: { Authorization: `Bearer ${secret}` } });
  expect(response.status, "la tâche doit accepter le secret du serveur").toBe(200);
  return response.json() as Promise<{ dailyDigestsSent?: number }>;
}

test("le soir, le récap des séances confirmées du lendemain part une seule fois", async () => {
  test.skip(paris().hour < 17, "Le récap ne part qu'à partir de 17 h, heure de Paris");
  const tomorrow = paris(1).date;

  const [profile] = await sql`SELECT id, email, "reminderSettings" FROM "BusinessProfile" WHERE "organizationId" = ${ORG} LIMIT 1`;
  test.skip(!profile || !String(profile.email ?? "").trim(), "Profil de test sans adresse e-mail");
  const previousSettings = profile.reminderSettings;
  const settings = { ...(previousSettings ?? {}), dailyDigestEnabled: true, dailyDigestHour: 17 };

  await sql`DELETE FROM "Appointment" WHERE "clientName" LIKE ${`${MARKER}%`}`;
  await sql`DELETE FROM "SentNotification" WHERE "organizationId" = ${ORG} AND kind = 'DAILY_DIGEST' AND key = ${tomorrow}`;
  await sql`UPDATE "BusinessProfile" SET "reminderSettings" = ${JSON.stringify(settings)}::jsonb WHERE id = ${profile.id}`;

  try {
    await sql`
      INSERT INTO "Appointment" (id, "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, "createdAt", "updatedAt", "organizationId")
      VALUES (${`e2e-recap-${Date.now()}`}, ${`${MARKER} Client`}, 'Rex', 'Ostéopathie', ${tomorrow}::date, '09:00', 45, 'DOMICILE', '1 rue Test, Rouen', 60, 'CONFIRMED', '', now(), now(), ${ORG})`;

    await runJobs();
    const sent = await sql`SELECT "sentAt" FROM "SentNotification" WHERE "organizationId" = ${ORG} AND kind = 'DAILY_DIGEST' AND key = ${tomorrow}`;
    expect(sent, "un récap pour demain, et un seul").toHaveLength(1);
    expect(sent[0].sentAt, "marqué envoyé").not.toBeNull();

    const second = await runJobs();
    expect(second.dailyDigestsSent ?? 0, "pas de second envoi au passage suivant").toBe(0);
    const after = await sql`SELECT id FROM "SentNotification" WHERE "organizationId" = ${ORG} AND kind = 'DAILY_DIGEST' AND key = ${tomorrow}`;
    expect(after).toHaveLength(1);
  } finally {
    await sql`DELETE FROM "Appointment" WHERE "clientName" LIKE ${`${MARKER}%`}`;
    await sql`UPDATE "BusinessProfile" SET "reminderSettings" = ${previousSettings === null ? null : JSON.stringify(previousSettings)}::jsonb WHERE id = ${profile.id}`;
  }
});
