import { config } from "dotenv";
import { neon } from "./sql";

const PRACTITIONER = "praticien-test@pf-osteo-animale.fr";

/**
 * Les liens vers Secteurs ne s'affichent qu'avec le droit de gérer les
 * réglages publics. Le donne au praticien de test le temps de `run`, puis
 * rétablit ses droits.
 */
export async function withSectorRight(run: () => Promise<void>): Promise<void> {
  config({ path: ".env.local" });
  const sql = neon(process.env.DATABASE_URL!);
  const [account] = await sql`SELECT permissions FROM "User" WHERE email = ${PRACTITIONER}`;
  await sql`UPDATE "User" SET permissions = array_append(array_remove(permissions, 'MANAGE_PUBLIC_SETTINGS'), 'MANAGE_PUBLIC_SETTINGS') WHERE email = ${PRACTITIONER}`;
  try {
    await run();
  } finally {
    await sql`UPDATE "User" SET permissions = ${account.permissions}::text[] WHERE email = ${PRACTITIONER}`;
  }
}

/** L'inverse : ce droit peut rester d'un autre test, ou d'un lancement précédent. */
export async function withoutSectorRight(run: () => Promise<void>): Promise<void> {
  config({ path: ".env.local" });
  const sql = neon(process.env.DATABASE_URL!);
  const [account] = await sql`SELECT permissions FROM "User" WHERE email = ${PRACTITIONER}`;
  await sql`UPDATE "User" SET permissions = array_remove(permissions, 'MANAGE_PUBLIC_SETTINGS') WHERE email = ${PRACTITIONER}`;
  try {
    await run();
  } finally {
    await sql`UPDATE "User" SET permissions = ${account.permissions}::text[] WHERE email = ${PRACTITIONER}`;
  }
}
