import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { appointmentLabels, moveConfirmCopy } from "../src/components/appointments/appointment-labels";
import { statusLabelOf, statusTone } from "../src/components/appointments/appointment-status";
import type { Appointment } from "../src/data/appointments";
import { capitalizeFirst, deNom } from "../src/lib/format";

test("deNom : « de » devant une consonne, « d’ » devant une voyelle ou un h", () => {
  assert.equal(deNom("Macaire"), "de Macaire");
  assert.equal(deNom("Andoche"), "d’Andoche");
  assert.equal(deNom("Hermès"), "d’Hermès");
  assert.equal(deNom("hugo"), "d’hugo");
  assert.equal(deNom("Yuki"), "d’Yuki");
});

test("deNom : voyelles accentuées et capitales", () => {
  assert.equal(deNom("Élodie"), "d’Élodie");
  assert.equal(deNom("éclair"), "d’éclair");
  assert.equal(deNom("Îlot"), "d’Îlot");
  assert.equal(deNom("ÉMILE"), "d’ÉMILE");
  assert.equal(deNom("OSCAR"), "d’OSCAR");
  assert.equal(deNom("BALTO"), "de BALTO");
});

test("deNom : apostrophe typographique, espaces retirés, nom vide", () => {
  assert.ok(deNom("Ulysse").includes("’"));
  assert.ok(!deNom("Ulysse").includes("'"));
  assert.equal(deNom("  Ulysse "), "d’Ulysse");
  assert.equal(deNom(""), "");
  assert.equal(deNom("   "), "");
});

test("capitalizeFirst : seule la première lettre change", () => {
  assert.equal(capitalizeFirst("mercredi 16 décembre"), "Mercredi 16 décembre");
  assert.equal(capitalizeFirst("éclair"), "Éclair");
  assert.equal(capitalizeFirst("Déjà"), "Déjà");
  assert.equal(capitalizeFirst(""), "");
});

test("déplacer : la confirmation dit « Déplacer », une demande dit « Proposer un autre horaire »", () => {
  assert.deepEqual(moveConfirmCopy("confirmed"), { title: "Déplacer ce rendez-vous ?", confirmLabel: "Déplacer" });
  assert.deepEqual(moveConfirmCopy("pending"), { title: "Proposer cet horaire ?", confirmLabel: appointmentLabels.proposeOtherTime });
});

test("une demande expirée se lit « Expirée », en gris ; un refus reste « Annulé », en rouge", () => {
  const base = { status: "cancelled" } as Appointment;
  assert.equal(statusLabelOf({ ...base, expired: true }), "Expirée");
  assert.notEqual(statusLabelOf(base), "Expirée");
  assert.match(statusTone("cancelled", true).chip, /muted/);
  assert.doesNotMatch(statusTone("cancelled").chip, /muted/);
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test("les anciens libellés ne s’affichent plus dans src/components", () => {
  // Hors commentaires : on ne cherche que des chaînes et du texte JSX.
  const forbidden = [/["'`>]\s*Décaler/, /["'`>]\s*Répondre\s*["'`<]/, /["'`>]\s*Consultation réalisée/, /["'`>]\s*Accepter\s*["'`<]/, /["'`>]\s*Oui, réalisée/];
  const hits: string[] = [];
  // appointment-labels.ts est la source : ses formes courtes (bloc « À traiter ») y sont voulues.
  for (const file of sourceFiles(join(process.cwd(), "src", "components")).filter((path) => !path.endsWith("appointment-labels.ts"))) {
    const code = readFileSync(file, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    for (const pattern of forbidden) if (pattern.test(code)) hits.push(`${file} : ${pattern}`);
  }
  assert.deepEqual(hits, []);
});
