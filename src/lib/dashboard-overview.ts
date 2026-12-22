import "server-only";
import { getAvailability, getBusinessProfile } from "@/lib/business-profile-actions";
import { getClients } from "@/lib/clients";
import { getReminders } from "@/lib/reminders";
import { getTours, getTourStops, getZones } from "@/lib/tours";
import type { Client } from "@/data/clients";
import type { Reminder } from "@/data/reminders";
import type { Tour, TourAppointment, Zone } from "@/data/tours";
import type { AvailabilitySettings } from "@/data/settings";
import { departurePoint, type PracticeMode } from "@/lib/practice-mode";
import type { Coordinates } from "@/data/tours";
import { requireUser } from "@/lib/auth/dal";
import { firstVisitsSince } from "@/lib/new-clients";
import { currentDb } from "@/lib/organization";

export type DashboardOverviewData = {
  clients: Client[];
  /** Jour de la première séance des clients venus depuis le mois dernier (« Nouveaux clients »). */
  firstVisits: string[];
  tours: Tour[];
  zones: Zone[];
  tourAppointments: Record<string, TourAppointment[]>;
  reminders: Reminder[];
  practiceMode: PracticeMode;
  cabinetAvailable: boolean;
  homeAvailable: boolean;
  // Horaires, fermetures programmées et message client : le badge du tableau
  // de bord annonce « fermé du 25 au 2 », pas seulement « ouvert ».
  availability: AvailabilitySettings;
  /** Cabinet, ou point de départ privé : d'où se compte la route vers une visite à domicile. */
  departure: Coordinates | null;
};

export async function getDashboardOverviewData(): Promise<DashboardOverviewData> {
  // Page et mise en page se rendent en parallèle : sans ce contrôle ici, un
  // visiteur déconnecté verrait une erreur avant que la mise en page ait eu
  // le temps de le renvoyer vers la connexion.
  await requireUser();
  const now = new Date();
  const [clients, firstVisits, tours, zones, tourAppointments, reminders, businessProfile, availability] = await Promise.all([
    getClients(),
    currentDb().then((db) => firstVisitsSince(db, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)), now)),
    getTours(),
    getZones(),
    getTourStops(),
    getReminders(),
    getBusinessProfile(),
    getAvailability(),
  ]);

  const start = departurePoint(businessProfile);
  const departure = start?.latitude != null && start.longitude != null ? { lat: start.latitude, lng: start.longitude } : null;
  return { clients, firstVisits, tours, zones, tourAppointments, reminders, practiceMode: businessProfile.practiceMode, cabinetAvailable: businessProfile.cabinetAvailable, homeAvailable: businessProfile.homeAvailable, availability, departure };
}
