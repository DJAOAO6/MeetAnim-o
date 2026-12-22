import { NextResponse } from "next/server";
import { renewCurrentSession } from "@/lib/auth/session-store";

/**
 * Prolonge la session de qui se sert du logiciel. Une route plutôt que la
 * mise en page : un composant serveur ne peut pas poser de cookie.
 */
export async function POST() {
  await renewCurrentSession();
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
