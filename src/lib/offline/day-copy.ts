import type { Appointment } from "@/data/appointments";
import { parisDateId } from "@/lib/paris-time";
import { toTelHref } from "@/lib/phone";

/**
 * « Ma journée » gardée sur l'appareil pour quand le réseau manque (étude du
 * 2026-12-22, décisions de Loïc) : aujourd'hui et demain, sans notes.
 *
 * Seuls les champs écrits ici quittent la page. Jamais un `...appointment` :
 * un champ ajouté plus tard au rendez-vous (prix, notes, santé) partirait
 * avec. La page qui les affiche est public/ma-journee.html.
 */
export type DayCopyVisit = {
  date: string;
  start: string;
  duration: number;
  clientName: string;
  /** Prêt pour un lien `tel:` ; absent si le numéro n'est pas reconnu. */
  tel?: string;
  animal: string;
  service: string;
  /** Adresse du rendez-vous à domicile ; absente au cabinet. */
  address?: string;
  done: boolean;
};

export type DayCopy = {
  /** Compte à qui la copie appartient : un autre compte l'efface. */
  owner: string;
  /** Quand le serveur a donné ces rendez-vous (ISO), affiché en tête de page. */
  copiedAt: string;
  /** Jours couverts : un jour absent n'est pas un jour sans rendez-vous. */
  days: string[];
  visits: DayCopyVisit[];
  /** Couleurs du thème choisi, la page étant hors du logiciel. */
  theme: Record<string, string>;
};

export function dayCopyOf(appointments: readonly Appointment[], owner: string, copiedAt: string, now: Date = new Date()): Omit<DayCopy, "theme"> {
  const days = [parisDateId(now), parisDateId(now, 1)];
  const visits = appointments
    // Ni les annulés, ni les demandes sans réponse : ce ne sont pas des visites.
    .filter((item) => days.includes(item.date) && (item.status === "confirmed" || item.status === "completed"))
    .sort((first, second) => `${first.date} ${first.start}`.localeCompare(`${second.date} ${second.start}`))
    .map((item): DayCopyVisit => {
      const tel = item.clientPhone ? toTelHref(item.clientPhone) : null;
      return {
        date: item.date,
        start: item.start,
        duration: item.duration,
        clientName: item.clientName,
        ...(tel ? { tel } : {}),
        animal: `${item.animalName}${item.animalSpecies ? ` · ${item.animalSpecies.toLocaleLowerCase("fr-FR")}` : ""}`,
        service: item.serviceName,
        ...(item.mode === "home" && item.location ? { address: item.location } : {}),
        done: item.status === "completed",
      };
    });
  return { owner, copiedAt, days, visits };
}
