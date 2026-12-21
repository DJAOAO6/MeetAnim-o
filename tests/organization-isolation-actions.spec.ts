import { readFileSync } from "node:fs";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";
import { config } from "dotenv";
import { BASE_URL } from "./helpers/base-url";
import { actionIdsIn } from "./helpers/action-ids";
import { PRACTITIONER_STATE } from "./helpers/auth-state";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);
const BASE = BASE_URL;

/**
 * Cloisonnement, épreuve de force : identifiants d'un autre cabinet en main.
 *
 * L'interface ne propose jamais les données d'un autre professionnel, mais
 * les actions du serveur sont appelables directement — leurs identifiants
 * sont dans le JavaScript public, comme le montre tests/audit. Ce fichier
 * s'en sert pour demander, au nom du cabinet A, la modification ou la
 * suppression de données du cabinet B.
 *
 * **Tous les droits sont accordés au compte de test** pendant ces essais :
 * sans cela, un refus pourrait venir d'une permission manquante, et ne
 * prouverait rien du cloisonnement. Ici, le seul motif possible de refus est
 * que la donnée appartient à quelqu'un d'autre.
 *
 * Chaque essai vérifie la base, pas le message : ce qui compte est que la
 * ligne de B soit toujours là, inchangée.
 *
 * Ces essais demandent un serveur de développement : un build ne publie pas
 * le nom des actions, seulement leur identifiant. C'est une bonne chose en
 * production — mais ici, sans les noms, on ne saurait pas laquelle appeler.
 */
const OTHER = "org-e2e-actions-b";
const MARKER = "E2E-Forcage";
const EMAIL = "praticien-test@pf-osteo-animale.fr";

const id = (suffix: string) => `${OTHER}-${suffix}`;

let originalPermissions: string[] = [];

async function seedOtherCabinet() {
  await cleanup();
  await sql`INSERT INTO "Organization" (id, name, "createdAt", "updatedAt") VALUES (${OTHER}, ${`${MARKER} Cabinet B`}, now(), now())`;

  await sql`
    INSERT INTO "Client" (id, "organizationId", "firstName", "lastName", phone, email, city, address, "updatedAt")
    VALUES (${id("client")}, ${OTHER}, 'Camille', ${`${MARKER}Cliente`}, '0600000000', 'forcage@example.fr', 'Dieppe', '2 rue Ailleurs', now())`;
  await sql`
    INSERT INTO "Animal" (id, "organizationId", "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt")
    VALUES (${id("animal")}, ${OTHER}, ${id("client")}, ${`${MARKER}Filou`}, 'Chien', '', '', '', '', '', '', '', '', '', '', now())`;
  await sql`
    INSERT INTO "Appointment" (id, "organizationId", "clientId", "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, "createdAt", "updatedAt")
    VALUES (${id("rdv")}, ${OTHER}, ${id("client")}, ${`${MARKER} Cliente`}, ${`${MARKER}Filou`}, 'Ostéopathie',
            ${new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)}::date, '10:00', 45, 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now())`;
  await sql`
    INSERT INTO "Service" (id, "organizationId", name, description, duration, animals, "cabinetPrice", "homePrice", "zoneFees", "suggestedReminder", "createdAt")
    VALUES (${id("service")}, ${OTHER}, ${`${MARKER} Prestation`}, '', 45, ARRAY['Chien']::text[], 60, 70, '{}'::jsonb, '6 mois', now())`;
  await sql`INSERT INTO "Zone" (id, "organizationId", name) VALUES (${id("zone")}, ${OTHER}, ${`${MARKER} Zone`})`;
  await sql`
    INSERT INTO "Tour" (id, "organizationId", name, recurrence, day, "dateLabel", "startTime", "endTime", "zoneId", status, "estimatedKm", "startType", "zoneVersion")
    VALUES (${id("tour")}, ${OTHER}, ${`${MARKER} Tournée`}, 'Toutes les semaines', 'Jeudi', 'Chaque jeudi', '09:00', '18:00', ${id("zone")}, 'ACTIVE', 0, 'CABINET', 1)`;
  await sql`
    INSERT INTO "Reminder" (id, "organizationId", "clientId", "animalId", "lastConsultation", "dueDate", delay, status, note, "createdAt", "updatedAt")
    VALUES (${id("rappel")}, ${OTHER}, ${id("client")}, ${id("animal")}, now(), now(), 'SIX_MONTHS', 'UPCOMING', ${MARKER}, now(), now())`;
  await sql`
    INSERT INTO "BlockedSlot" (id, "organizationId", date, "startTime", "endTime", reason, "createdAt")
    VALUES (${id("blocage")}, ${OTHER}, ${new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)}::date, '08:00', '09:00', ${MARKER}, now())`;
}

async function cleanup() {
  await sql`DELETE FROM "Reminder" WHERE "organizationId" = ${OTHER}`;
  await sql`DELETE FROM "BlockedSlot" WHERE "organizationId" = ${OTHER}`;
  await sql`DELETE FROM "Appointment" WHERE "organizationId" = ${OTHER}`;
  await sql`DELETE FROM "Animal" WHERE "organizationId" = ${OTHER}`;
  await sql`DELETE FROM "Client" WHERE "organizationId" = ${OTHER}`;
  await sql`DELETE FROM "Tour" WHERE "organizationId" = ${OTHER}`;
  await sql`DELETE FROM "Zone" WHERE "organizationId" = ${OTHER}`;
  await sql`DELETE FROM "Service" WHERE "organizationId" = ${OTHER}`;
  await sql`DELETE FROM "User" WHERE "organizationId" = ${OTHER}`;
  await sql`DELETE FROM "Organization" WHERE id = ${OTHER}`;
}

function practitionerCookie(): string {
  const state = JSON.parse(readFileSync(PRACTITIONER_STATE, "utf8")) as { cookies: { name: string; value: string }[] };
  return state.cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}

/**
 * Identifiants des actions, tels qu'ils apparaissent dans le JavaScript
 * servi. Une action n'apparaît que dans les pages qui s'en servent : on
 * parcourt donc plusieurs écrans et on réunit ce qu'on y trouve, comme le
 * ferait quelqu'un qui cherche à en appeler une de l'extérieur.
 */
async function collectActionIds(paths: string[]): Promise<Record<string, string>> {
  const cookie = practitionerCookie();
  const ids: Record<string, string> = {};
  const seen = new Set<string>();
  for (const path of paths) {
    const html = await (await fetch(`${BASE}${path}`, { headers: { Cookie: cookie } })).text();
    for (const chunk of new Set(html.match(/\/_next\/static\/[^"'\s]+\.js/g) ?? [])) {
      if (seen.has(chunk)) continue;
      seen.add(chunk);
      const js = await (await fetch(`${BASE}${chunk}`)).text();
      Object.assign(ids, actionIdsIn(js));
    }
  }
  return ids;
}

let actions: Record<string, string> = {};

/**
 * Appelle une action et rend sa réponse brute, après s'être assuré que le
 * refus éventuel ne vient pas d'un droit manquant : le compte de test les a
 * tous. Sans cette vérification, un test pourrait « passer » pour une raison
 * qui n'a rien à voir avec le cloisonnement.
 */
async function callAction(actionId: string, args: unknown[], path: string): Promise<string> {
  const response = await fetch(`${BASE}${path}`, {
    method: "POST",
    redirect: "manual",
    headers: {
      "Next-Action": actionId,
      "Content-Type": "text/plain;charset=UTF-8",
      Accept: "text/x-component",
      Origin: BASE,
      Cookie: practitionerCookie(),
    },
    body: JSON.stringify(args),
  });
  const raw = await response.text();
  // Le message rendu à l'utilisateur, pas le mot « permission » : une erreur
  // Prisma cite le code source, qui contient le nom de la vérification.
  expect(/n[’']avez pas la permission/.test(raw), `refus pour droit manquant, pas pour cloisonnement : ${raw.slice(0, 200)}`).toBe(false);
  return raw;
}

/**
 * Ce qui reste au cabinet B, table par table. Une requête par table plutôt
 * qu'un nom de table interpolé : on n'assemble pas de SQL à la main, même
 * dans un test.
 */
async function remainingRows(): Promise<Record<string, number>> {
  const [row] = await sql`
    SELECT
      (SELECT count(*)::int FROM "Client"       WHERE "organizationId" = ${OTHER}) AS clients,
      (SELECT count(*)::int FROM "Animal"       WHERE "organizationId" = ${OTHER}) AS animaux,
      (SELECT count(*)::int FROM "Appointment"  WHERE "organizationId" = ${OTHER}) AS rendezvous,
      (SELECT count(*)::int FROM "Service"      WHERE "organizationId" = ${OTHER}) AS prestations,
      (SELECT count(*)::int FROM "Zone"         WHERE "organizationId" = ${OTHER}) AS zones,
      (SELECT count(*)::int FROM "Tour"         WHERE "organizationId" = ${OTHER}) AS tournees,
      (SELECT count(*)::int FROM "Reminder"     WHERE "organizationId" = ${OTHER}) AS rappels,
      (SELECT count(*)::int FROM "BlockedSlot"  WHERE "organizationId" = ${OTHER}) AS blocages`;
  return row as Record<string, number>;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await seedOtherCabinet();
  const [ownClient] = await sql`SELECT id FROM "Client" WHERE "organizationId" <> ${OTHER} ORDER BY "createdAt" LIMIT 1`;
  actions = await collectActionIds([
    "/dashboard",
    "/dashboard/clients",
    ownClient ? `/dashboard/clients/${ownClient.id}` : "/dashboard/clients",
    "/dashboard/agenda",
    "/dashboard/secteurs",
    "/dashboard/rappels",
    "/dashboard/parametres?tab=services",
  ]);
  // Tous les droits : un refus ne pourra donc venir que du cloisonnement.
  const [account] = await sql`SELECT permissions FROM "User" WHERE email = ${EMAIL}`;
  originalPermissions = account.permissions as string[];
  await sql`UPDATE "User" SET permissions = ARRAY['DELETE_CLIENTS', 'VIEW_FINANCES', 'MANAGE_PUBLIC_SETTINGS', 'MANAGE_DOCUMENTS'] WHERE email = ${EMAIL}`;
});

test.afterAll(async () => {
  await sql`UPDATE "User" SET permissions = ${originalPermissions}::text[] WHERE email = ${EMAIL}`;
  await cleanup();
});

test("supprimer le client d'un autre cabinet ne supprime rien", async () => {
  expect(actions.deleteClientAction, "l'action de suppression doit être trouvable : sans elle, ce test ne prouverait rien").toBeTruthy();
  await callAction(actions.deleteClientAction, [id("client")], "/dashboard/clients");

  const [row] = await sql`SELECT count(*)::int AS n FROM "Client" WHERE id = ${id("client")}`;
  expect(row.n, "le client du cabinet B est toujours là").toBe(1);
});

test("supprimer son animal, son rendez-vous ou son rappel ne supprime rien non plus", async () => {
  expect(actions.deleteAnimalAction, "action de suppression d'animal trouvée").toBeTruthy();
  expect(actions.updateAppointmentStatusAction, "action de changement de statut trouvée").toBeTruthy();
  await callAction(actions.deleteAnimalAction, [id("animal")], "/dashboard/clients");
  await callAction(actions.updateAppointmentStatusAction, [id("rdv"), "cancelled"], "/dashboard/agenda");

  const [animal] = await sql`SELECT count(*)::int AS n FROM "Animal" WHERE id = ${id("animal")}`;
  const [rdv] = await sql`SELECT status FROM "Appointment" WHERE id = ${id("rdv")}`;
  expect(animal.n, "l'animal du cabinet B est toujours là").toBe(1);
  expect(rdv?.status, "son rendez-vous n'a pas été annulé depuis un autre cabinet").toBe("CONFIRMED");
});

test("modifier le client d'un autre cabinet ne change rien chez lui", async () => {
  expect(actions.updateClientAction, "action de modification trouvée").toBeTruthy();
  await callAction(actions.updateClientAction, [id("client"), { firstName: "Piraté", lastName: "Piraté", phone: "0000000000", email: "pirate@example.fr", address: "", postalCode: "", city: "", notes: "" }], "/dashboard/clients");

  const [row] = await sql`SELECT "firstName", "lastName" FROM "Client" WHERE id = ${id("client")}`;
  expect(row.firstName, "le prénom n'a pas bougé").toBe("Camille");
  expect(row.lastName, "le nom n'a pas bougé").toBe(`${MARKER}Cliente`);
});

test("annuler l'intervention, supprimer le secteur ou la prestation d'un autre cabinet ne supprime rien", async () => {
  expect(actions.cancelInterventionAction, "action d'annulation d'intervention trouvée").toBeTruthy();
  expect(actions.archiveSectorAction, "action de suppression de secteur trouvée").toBeTruthy();
  expect(actions.deleteServiceAction, "action de suppression de prestation trouvée").toBeTruthy();
  await callAction(actions.cancelInterventionAction, [id("tour")], "/dashboard/secteurs");
  await callAction(actions.archiveSectorAction, [id("zone")], "/dashboard/secteurs");
  await callAction(actions.deleteServiceAction, [id("service")], "/dashboard/parametres");

  const [tour] = await sql`SELECT status FROM "Tour" WHERE id = ${id("tour")}`;
  const [zone] = await sql`SELECT "archivedAt" FROM "Zone" WHERE id = ${id("zone")}`;
  const [service] = await sql`SELECT count(*)::int AS n FROM "Service" WHERE id = ${id("service")}`;
  expect(tour?.status, "l'intervention du cabinet B est toujours active").toBe("ACTIVE");
  expect(zone, "son secteur existe toujours").toBeTruthy();
  expect(zone.archivedAt, "et n'est pas archivé").toBeNull();
  expect(service.n, "sa prestation aussi").toBe(1);
});

test("rien de ce cabinet n'apparaît dans les écrans du praticien", async () => {
  for (const path of ["/dashboard", "/dashboard/clients", "/dashboard/agenda", "/dashboard/secteurs", "/dashboard/rappels", "/dashboard/parametres?tab=services", "/dashboard/statistiques", "/dashboard/carte"]) {
    const html = await (await fetch(`${BASE}${path}`, { headers: { Cookie: practitionerCookie() } })).text();
    expect(html.includes(MARKER), `« ${MARKER} » ne doit pas apparaître dans ${path}`).toBe(false);
  }
});

test("au bout du compte, le cabinet B a toujours toutes ses données", async () => {
  // Le test prouve un cloisonnement, pas une absence : si les données de B
  // avaient disparu, les vérifications ci-dessus auraient pu passer pour de
  // mauvaises raisons.
  const remaining = await remainingRows();
  for (const [table, count] of Object.entries(remaining)) {
    expect(count, `le cabinet B a toujours ses ${table}`).toBe(1);
  }
});

/**
 * Les comptes de l'équipe : l'administrateur d'un espace ne gère que les
 * siens. Sans cette règle, changer l'adresse d'un compte d'un autre espace
 * puis demander un nouveau mot de passe suffirait à s'en emparer.
 *
 * Ces actions demandent le rôle administrateur : le compte de test le reçoit
 * le temps de l'essai — sinon le refus viendrait du rôle, et ne prouverait
 * rien. Un témoin vérifie que l'action, sur son propre compte, passe bien.
 */
test.describe("comptes de l'équipe", () => {
  const OTHER_ADMIN = `${OTHER}-admin`;
  const OTHER_ADMIN_EMAIL = "forcage-admin-b@example.fr";
  const PLATFORM_IN_OWN = "forcage-plateforme-a@example.fr";
  let originalRole = "PRACTITIONER";
  let selfId = "";
  let teamActions: Record<string, string> = {};

  test.beforeAll(async () => {
    const [self] = await sql`SELECT id, role FROM "User" WHERE email = ${EMAIL}`;
    selfId = self.id as string;
    originalRole = self.role as string;
    await sql`UPDATE "User" SET role = 'ADMIN' WHERE id = ${selfId}`;
    await sql`DELETE FROM "User" WHERE email IN (${OTHER_ADMIN_EMAIL}, ${PLATFORM_IN_OWN})`;
    await sql`
      INSERT INTO "User" (id, email, "passwordHash", "firstName", "lastName", role, permissions, "organizationId", "updatedAt")
      VALUES (${OTHER_ADMIN}, ${OTHER_ADMIN_EMAIL}, 'x', 'Admin', ${MARKER}, 'ADMIN', ARRAY[]::text[], ${OTHER}, now())`;
    // Un compte de super-administration dans le même espace : même un
    // administrateur de cet espace ne le modifie pas.
    await sql`
      INSERT INTO "User" (id, email, "passwordHash", "firstName", "lastName", role, permissions, "platformAdmin", "updatedAt")
      VALUES (${`${OTHER}-plateforme`}, ${PLATFORM_IN_OWN}, 'x', 'Plateforme', ${MARKER}, 'ADMIN', ARRAY[]::text[], true, now())`;
    teamActions = await collectActionIds(["/dashboard/parametres/administration"]);
  });

  test.afterAll(async () => {
    await sql`UPDATE "User" SET role = ${originalRole}::"UserRole" WHERE id = ${selfId}`;
    await sql`DELETE FROM "AuditLog" WHERE "entityId" IN (${OTHER_ADMIN}, ${`${OTHER}-plateforme`})`;
    await sql`DELETE FROM "User" WHERE email IN (${OTHER_ADMIN_EMAIL}, ${PLATFORM_IN_OWN})`;
  });

  test("le témoin : sur son propre compte, l'action passe", async () => {
    expect(teamActions.setUserPermissions, "action de droits trouvée").toBeTruthy();
    // Un décompte avant/après plutôt qu'une date : la colonne est sans fuseau.
    const countLogs = async () => (await sql`SELECT count(*)::int AS n FROM "AuditLog" WHERE action = 'USER_UPDATED' AND "entityId" = ${selfId}`)[0].n as number;
    const before = await countLogs();
    await callAction(teamActions.setUserPermissions, [selfId, ["DELETE_CLIENTS", "VIEW_FINANCES", "MANAGE_PUBLIC_SETTINGS", "MANAGE_DOCUMENTS"]], "/dashboard/parametres/administration");
    expect(await countLogs(), "sinon, les refus ci-dessous ne prouveraient rien").toBe(before + 1);
  });

  test("un compte d'un autre espace ne se modifie ni ne se supprime", async () => {
    for (const name of ["setUserRole", "setUserActive", "setUserTwoFactor", "setUserPermissions", "updateUserProfileAction", "deleteUserAction"]) {
      expect(teamActions[name], `action ${name} trouvée`).toBeTruthy();
    }
    await callAction(teamActions.setUserRole, [OTHER_ADMIN, "SECRETARY"], "/dashboard/parametres/administration");
    await callAction(teamActions.setUserActive, [OTHER_ADMIN, false], "/dashboard/parametres/administration");
    await callAction(teamActions.setUserTwoFactor, [OTHER_ADMIN, true], "/dashboard/parametres/administration");
    await callAction(teamActions.setUserPermissions, [OTHER_ADMIN, ["DELETE_CLIENTS"]], "/dashboard/parametres/administration");
    await callAction(teamActions.updateUserProfileAction, [OTHER_ADMIN, { firstName: "Pirate", lastName: "Pirate", email: "pirate-admin@example.fr" }], "/dashboard/parametres/administration");
    await callAction(teamActions.deleteUserAction, [OTHER_ADMIN], "/dashboard/parametres/administration");

    const [row] = await sql`SELECT role, active, "twoFactorEnabled", permissions, email, "firstName" FROM "User" WHERE id = ${OTHER_ADMIN}`;
    expect(row, "le compte de l'autre espace existe toujours").toBeTruthy();
    expect([row.role, row.active, row.twoFactorEnabled, row.permissions, row.email, row.firstName]).toEqual(["ADMIN", true, false, [], OTHER_ADMIN_EMAIL, "Admin"]);
  });

  test("un compte de super-administration n'est modifié que par son titulaire", async () => {
    await callAction(teamActions.updateUserProfileAction, [`${OTHER}-plateforme`, { firstName: "Pirate", lastName: "Pirate", email: "pirate-plateforme@example.fr" }], "/dashboard/parametres/administration");
    await callAction(teamActions.setUserTwoFactor, [`${OTHER}-plateforme`, true], "/dashboard/parametres/administration");
    const [row] = await sql`SELECT email, "twoFactorEnabled" FROM "User" WHERE id = ${`${OTHER}-plateforme`}`;
    expect([row.email, row.twoFactorEnabled], "ni son adresse ni sa double authentification n'ont bougé").toEqual([PLATFORM_IN_OWN, false]);
  });
});

/**
 * Un module fermé l'est côté serveur, pas seulement dans le menu : l'action
 * forgée est refusée, même sur les données de son propre espace. Témoin :
 * la même action passe une fois le module rouvert.
 */
test.describe("modules fermés", () => {
  const OWN_ZONE = "e2e-module-zone";
  let originalModules: string[] = [];

  test.beforeAll(async () => {
    const [organization] = await sql`SELECT o.id, o.modules FROM "Organization" o JOIN "User" u ON u."organizationId" = o.id WHERE u.email = ${EMAIL}`;
    originalModules = organization.modules as string[];
    await sql`DELETE FROM "Zone" WHERE id = ${OWN_ZONE}`;
    await sql`INSERT INTO "Zone" (id, "organizationId", name) VALUES (${OWN_ZONE}, ${organization.id}, ${`${MARKER} Zone à soi`})`;
  });

  test.afterAll(async () => {
    await sql`UPDATE "Organization" SET modules = ${originalModules}::text[] WHERE id = (SELECT "organizationId" FROM "User" WHERE email = ${EMAIL})`;
    await sql`DELETE FROM "Zone" WHERE id = ${OWN_ZONE}`;
  });

  test("sans le module Secteurs, supprimer son propre secteur est refusé ; avec, ça passe", async () => {
    expect(actions.archiveSectorAction, "action de suppression de secteur trouvée").toBeTruthy();
    await sql`UPDATE "Organization" SET modules = array_remove(modules, 'TOURS') WHERE id = (SELECT "organizationId" FROM "User" WHERE email = ${EMAIL})`;
    const refused = await callAction(actions.archiveSectorAction, [OWN_ZONE], "/dashboard/secteurs");
    const [still] = await sql`SELECT "archivedAt" FROM "Zone" WHERE id = ${OWN_ZONE}`;
    expect(still.archivedAt, `module fermé : le secteur reste (${refused.slice(0, 120)})`).toBeNull();

    await sql`UPDATE "Organization" SET modules = ${originalModules}::text[] WHERE id = (SELECT "organizationId" FROM "User" WHERE email = ${EMAIL})`;
    await callAction(actions.archiveSectorAction, [OWN_ZONE], "/dashboard/secteurs");
    const [gone] = await sql`SELECT "archivedAt" FROM "Zone" WHERE id = ${OWN_ZONE}`;
    expect(gone.archivedAt, "module ouvert : la même action passe").not.toBeNull();
  });
});
