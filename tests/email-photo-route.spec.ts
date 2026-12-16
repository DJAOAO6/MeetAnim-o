import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * Photo du professionnel pour l'en-tête des e-mails aux clients (phase 2) :
 * servie par adresse, Gmail retirant les images en data:. Fermée comme la
 * page quand l'espace l'est ; rien quand il n'y a que les initiales.
 */
const SLUG = "pauline-faucillon";
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";

let original: { id: string; organizationId: string; photo: string; logo: string; suspendedAt: Date | null };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const [row] = await neon(process.env.DATABASE_URL!)`SELECT b.id, b."organizationId", b.photo, b.logo, o."suspendedAt" FROM "BusinessProfile" b JOIN "Organization" o ON o.id = b."organizationId" WHERE b.slug = ${SLUG}`;
  original = row as typeof original;
});

test.afterEach(async () => {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "BusinessProfile" SET photo = ${original.photo}, logo = ${original.logo} WHERE id = ${original.id}`;
  await sql`UPDATE "Organization" SET "suspendedAt" = ${original.suspendedAt} WHERE id = ${original.organizationId}`;
});

test("200 : la photo, en JPEG, sans deviner le type, en cache un jour", async ({ request }) => {
  await neon(process.env.DATABASE_URL!)`UPDATE "BusinessProfile" SET photo = ${JPEG}, logo = '' WHERE id = ${original.id}`;
  const response = await request.get(`/reserver/${SLUG}/photo?v=abc`, { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/jpeg");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["cache-control"]).toContain("max-age=86400");
  expect((await response.body()).subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
});

test("404 : espace suspendu", async ({ request }) => {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "BusinessProfile" SET photo = ${JPEG} WHERE id = ${original.id}`;
  await sql`UPDATE "Organization" SET "suspendedAt" = now() WHERE id = ${original.organizationId}`;
  const response = await request.get(`/reserver/${SLUG}/photo`, { maxRedirects: 0 });
  expect(response.status()).toBe(404);
});

test("404 : sans photo ni logo, ou seulement un SVG ou une adresse externe", async ({ request }) => {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "BusinessProfile" SET photo = '', logo = '' WHERE id = ${original.id}`;
  expect((await request.get(`/reserver/${SLUG}/photo`, { maxRedirects: 0 })).status()).toBe(404);
  await sql`UPDATE "BusinessProfile" SET photo = 'data:image/svg+xml;base64,PHN2Zy8+', logo = 'https://ailleurs.example/logo.png' WHERE id = ${original.id}`;
  expect((await request.get(`/reserver/${SLUG}/photo`, { maxRedirects: 0 })).status()).toBe(404);
});
