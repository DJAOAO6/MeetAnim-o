import { NextResponse } from "next/server";
import { RELEASE_NOTES } from "@/data/release-notes";
import { appVersion } from "@/lib/app-version";

export const dynamic = "force-dynamic";

/**
 * La version en service et ses dernières nouveautés. Un onglet ouvert avant
 * une mise à jour la compare à la sienne (DashboardRealtimeRefresh). Rien de
 * confidentiel ici : un identifiant de construction et des textes publics.
 */
export async function GET() {
  return NextResponse.json({ version: appVersion(), notes: RELEASE_NOTES.slice(0, 5) }, { headers: { "Cache-Control": "no-store" } });
}
