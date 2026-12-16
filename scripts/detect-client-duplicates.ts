/**
 * Doublons de clients, par espace (chantier 6) : LECTURE SEULE.
 *
 *   npx tsx scripts/detect-client-duplicates.ts            # base de .env.local
 *   npx tsx scripts/detect-client-duplicates.ts --details  # avec les noms
 *
 * Aucune écriture : une seule requête SELECT. Ne fusionne ni ne supprime
 * rien. Un même client chez deux professionnels n'est pas un doublon : tout
 * est regroupé par espace (organizationId).
 *
 * - Certain : même e-mail (sans casse ni espaces).
 * - Probable : même téléphone (06…, +33 6…, 0033 6… confondus) avec un nom
 *   proche ; ou même nom et prénom (accents, tirets, espaces et ordre
 *   ignorés) dans la même commune.
 * Sans les noms, la sortie ne donne que des identifiants et des nombres.
 */
import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

config({ path: process.env.DOTENV ?? ".env.local", quiet: true });
const details = process.argv.includes("--details");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

type Row = { id: string; organizationId: string; firstName: string; lastName: string; email: string; phone: string; city: string; archivedAt: Date | null };

const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const emailKey = (value: string) => value.trim().toLowerCase();
function phoneKey(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0033")) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith("33") && digits.length === 11) digits = `0${digits.slice(2)}`;
  return digits.length >= 9 ? digits : "";
}
/** Nom et prénom sans ordre : « Dupont Marie » = « Marie Dupont ». */
const nameKey = (row: Row) => [plain(row.firstName), plain(row.lastName)].sort().join("|");

function groupsBy(rows: Row[], key: (row: Row) => string): Row[][] {
  const map = new Map<string, Row[]>();
  for (const row of rows) {
    const value = key(row);
    if (!value) continue;
    map.set(value, [...(map.get(value) ?? []), row]);
  }
  return [...map.values()].filter((group) => group.length > 1);
}

const show = (group: Row[]) => group.map((row) => (details ? `${row.id} (${row.firstName} ${row.lastName}${row.archivedAt ? ", archivé" : ""})` : `${row.id}${row.archivedAt ? " (archivé)" : ""}`)).join(", ");

async function main() {
  const rows = await prisma.client.findMany({
    select: { id: true, organizationId: true, firstName: true, lastName: true, email: true, phone: true, city: true, archivedAt: true },
    orderBy: { createdAt: "asc" },
  });
  const byOrganization = new Map<string, Row[]>();
  for (const row of rows) byOrganization.set(row.organizationId, [...(byOrganization.get(row.organizationId) ?? []), row]);

  let total = 0;
  for (const [organizationId, clients] of byOrganization) {
    const certain = groupsBy(clients, (row) => emailKey(row.email));
    const samePhone = groupsBy(clients, (row) => phoneKey(row.phone))
      // Même foyer, deux personnes : seulement si le nom de famille est proche.
      .filter((group) => new Set(group.map((row) => plain(row.lastName))).size === 1);
    const sameName = groupsBy(clients, (row) => `${nameKey(row)}|${plain(row.city)}`);
    const found = certain.length + samePhone.length + sameName.length;
    total += found;
    console.log(`\nEspace ${organizationId} : ${clients.length} clients, ${certain.length} groupe(s) certain(s), ${samePhone.length + sameName.length} probable(s)`);
    for (const group of certain) console.log(`  certain   même e-mail      : ${show(group)}`);
    for (const group of samePhone) console.log(`  probable  même téléphone   : ${show(group)}`);
    for (const group of sameName) console.log(`  probable  même nom, commune : ${show(group)}`);
  }
  console.log(`\n${total} groupe(s) au total. Rien n'a été modifié.`);
}

main().finally(() => prisma.$disconnect());
