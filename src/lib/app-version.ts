import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";

let version: string | null | undefined;

/**
 * La version en service : l'identifiant que Next donne à chaque construction.
 * Lu par la page et par /api/version, donc toujours comparable. `null` avec
 * `next dev`, qui n'en écrit pas : rien n'annonce alors de mise à jour.
 */
export function appVersion(): string | null {
  if (process.env.NODE_ENV !== "production") return null;
  if (version === undefined) {
    try {
      version = readFileSync(path.join(process.cwd(), process.env.NEXT_DIST_DIR || ".next", "BUILD_ID"), "utf8").trim() || null;
    } catch {
      version = null;
    }
  }
  return version;
}
