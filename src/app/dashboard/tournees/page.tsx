import { redirect } from "next/navigation";

/**
 * L'ancienne page Tournées est retirée (décision de Loïc, 2026-12-19) :
 * les déplacements se planifient dans Secteurs. Les données restent en base.
 */
export default function TourneesPage() {
  redirect("/dashboard/secteurs");
}
