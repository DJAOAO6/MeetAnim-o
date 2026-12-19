import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";
import { config } from "dotenv";
import { BASE_URL } from "./helpers/base-url";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Rappels multiples (2026-12) : plusieurs rappels réglés, au client et au
 * professionnel. La tâche est déclenchée comme le fait le planificateur ; on
 * vérifie en base (SentNotification) quels rappels sont partis. Sans
 * Mailjet, aucun e-mail ne quitte le poste.
 */
const secret = process.env.CRON_SECRET ?? "e2e-cron-local";
const ORG = "org-1002-pattes";
const MARKER = "E2E-Regles";

function parisSlot(hoursAhead: number) {
  const at = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at).map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, start: `${parts.hour}:${parts.minute}` };
}

async function runJobs() {
  const response = await fetch(`${BASE_URL}/api/cron/daily?organization=${ORG}`, { headers: { Authorization: `Bearer ${secret}` } });
  expect(response.status).toBe(200);
}

test("plusieurs rappels : seul le plus proche part, au client comme au professionnel, une seule fois", async () => {
  const [profile] = await sql`SELECT id, "reminderSettings" FROM "BusinessProfile" WHERE "organizationId" = ${ORG} LIMIT 1`;
  const previous = profile.reminderSettings;
  const rules = [
    { id: "e2e-j2", hoursBefore: 48, recipient: "client", message: "Pensez au carnet de santé." },
    { id: "e2e-j1", hoursBefore: 24, recipient: "client", message: "" },
    { id: "e2e-pro", hoursBefore: 4, recipient: "professional", message: "" },
  ];
  await sql`UPDATE "BusinessProfile" SET "reminderSettings" = ${JSON.stringify({ ...(previous ?? {}), appointmentReminderRules: rules })}::jsonb WHERE id = ${profile.id}`;
  await sql`DELETE FROM "SentNotification" WHERE "organizationId" = ${ORG} AND key LIKE 'e2e-%'`;

  try {
    // Ce qui attendait déjà est réglé d'abord : on ne compte ensuite que nos rendez-vous.
    await runJobs();
    const [client] = await sql`
      INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt", "organizationId")
      VALUES (${`e2e-regles-${Date.now()}`}, 'Audit', ${`${MARKER}Client`}, '0600000000', 'regles-e2e@example.fr', 'Rouen', '1 rue Test', now(), ${ORG})
      RETURNING id`;
    const insert = async (label: string, hoursAhead: number) => {
      const slot = parisSlot(hoursAhead);
      const [row] = await sql`
        INSERT INTO "Appointment" (id, "clientId", "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, "createdAt", "updatedAt", "organizationId")
        VALUES (${`e2e-regles-${label}-${Date.now()}`}, ${client.id}, ${`${MARKER} ${label}`}, 'Rex', 'Ostéopathie', ${slot.date}::date, ${slot.start}, 45, 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now(), ${ORG})
        RETURNING id`;
      return row.id as string;
    };
    const inForty = await insert("quarante", 40);
    const inThree = await insert("trois", 3);

    await runJobs();
    const sent = await sql`SELECT key, "sentAt" FROM "SentNotification" WHERE "organizationId" = ${ORG} AND kind = 'APPOINTMENT_REMINDER' AND key LIKE 'e2e-%'`;
    const keys = sent.map((row) => String(row.key));
    expect(keys.filter((key) => key.includes(inForty)), "dans 40 h : le rappel « 2 jours avant » seul").toEqual([expect.stringMatching(/^e2e-j2:/)]);
    expect(keys.filter((key) => key.includes(inThree)).sort(), "dans 3 h : la veille au client, et le rappel du professionnel").toEqual([expect.stringMatching(/^e2e-j1:/), expect.stringMatching(/^e2e-pro:/)]);
    expect(sent.every((row) => row.sentAt !== null), "tous marqués envoyés").toBe(true);

    await runJobs();
    const again = await sql`SELECT count(*)::int AS count FROM "SentNotification" WHERE "organizationId" = ${ORG} AND key LIKE 'e2e-%'`;
    expect(again[0].count, "rien de plus au passage suivant").toBe(sent.length);
  } finally {
    await sql`DELETE FROM "Appointment" WHERE "clientName" LIKE ${`${MARKER}%`}`;
    await sql`DELETE FROM "Client" WHERE "lastName" LIKE ${`${MARKER}%`}`;
    await sql`DELETE FROM "SentNotification" WHERE "organizationId" = ${ORG} AND key LIKE 'e2e-%'`;
    await sql`UPDATE "BusinessProfile" SET "reminderSettings" = ${previous === null ? null : JSON.stringify(previous)}::jsonb WHERE id = ${profile.id}`;
  }
});
