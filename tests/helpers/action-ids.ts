import { existsSync, readFileSync } from "node:fs";

/**
 * Actions serveur présentes dans un fichier JavaScript servi : nom → identifiant.
 *
 * Le serveur de développement écrit le nom à côté de l'identifiant. Une
 * version compilée ne publie que l'identifiant : le nom se retrouve alors
 * dans le manifeste du build de test. Dans les deux cas, seules comptent les
 * actions dont l'identifiant est réellement dans le fichier servi — ce qu'un
 * visiteur peut appeler.
 */
export function actionIdsIn(js: string): Record<string, string> {
  const ids: Record<string, string> = {};
  for (const match of js.matchAll(/"([0-9a-f]{40,})":\{"name":"(\w+)"\}/g)) ids[match[2]] = match[1];
  const names = compiledNames();
  for (const match of js.matchAll(/"([0-9a-f]{40,})"/g)) {
    const name = names.get(match[1]);
    if (name) ids[name] = match[1];
  }
  return ids;
}

let cached: Map<string, string> | null = null;

function compiledNames(): Map<string, string> {
  if (cached) return cached;
  cached = new Map();
  // Posé par les scripts qui servent une version compilée.
  if (process.env.E2E_COMPILED !== "1") return cached;
  const path = `${process.env.NEXT_DIST_DIR}/server/server-reference-manifest.json`;
  if (!existsSync(path)) throw new Error(`Manifeste des actions introuvable (${path}) : les tests de sécurité ne vérifieraient rien.`);
  const manifest = JSON.parse(readFileSync(path, "utf8")) as { node: Record<string, { exportedName?: string }> };
  for (const [id, entry] of Object.entries(manifest.node)) if (entry.exportedName) cached.set(id, entry.exportedName);
  if (cached.size === 0) throw new Error("Le manifeste des actions ne donne aucun nom : les tests de sécurité ne vérifieraient rien.");
  return cached;
}
