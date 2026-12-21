import "server-only";
import { prisma } from "@/lib/db";
import { permissionLabels, type PermissionKey } from "@/lib/auth/permissions";
import { roleLabels } from "@/data/admin";

type Entry = { entityType: string | null; entityId: string | null; metadata: unknown };

const settingsSections: Record<string, string> = {
  availability: "disponibilités",
  "manual-availability": "ouverture des réservations",
  profile: "Mon cabinet",
  "public-page-published": "page de réservation publiée",
  "public-page-reset": "page de réservation réinitialisée",
  reminders: "rappels",
  service: "prestation",
  "service-deleted": "prestation supprimée",
  tour: "intervention",
  "tour-deleted": "intervention supprimée",
  "tour-status": "statut d’une intervention",
  zone: "zone",
  "zone-deleted": "zone supprimée",
  "zone-reassigned-deleted": "zone supprimée et clients réaffectés",
};

const statusLabels: Record<string, string> = {
  pending: "en attente",
  confirmed: "confirmé",
  completed: "réalisé",
  cancelled: "annulé",
};

const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function idsOf(entries: Entry[], type: string): string[] {
  return [...new Set(entries.filter((entry) => entry.entityType === type && entry.entityId).map((entry) => entry.entityId!))];
}

/** Ce qu'un changement de compte a modifié, en mots. */
function userChange(metadata: Record<string, unknown>): string | null {
  if (typeof metadata.role === "string") return `rôle : ${roleLabels[metadata.role as keyof typeof roleLabels] ?? metadata.role}`;
  if (typeof metadata.twoFactorEnabled === "boolean") return `double authentification ${metadata.twoFactorEnabled ? "activée" : "désactivée"}`;
  if (Array.isArray(metadata.permissions)) {
    const labels = metadata.permissions.map((key) => permissionLabels[key as PermissionKey]).filter(Boolean);
    return labels.length > 0 ? `permissions : ${labels.join(", ").toLocaleLowerCase("fr-FR")}` : "aucune permission supplémentaire";
  }
  if (typeof metadata.active === "boolean") return metadata.active ? "réactivé" : "désactivé";
  if (metadata.password) return "mot de passe changé";
  if (typeof metadata.sessionsRevoked === "number") return "autres appareils déconnectés";
  if (metadata.profile) return "profil mis à jour";
  return null;
}

/**
 * Le détail lisible de chaque événement du journal (refonte A30) : le nom de
 * la fiche, du rendez-vous ou du compte concerné, et ce qui a changé — plus
 * d'identifiants techniques. Les noms sont lus dans l'espace courant
 * seulement ; un élément effacé depuis est dit tel.
 */
export async function auditDetails(entries: Entry[], organizationId: string): Promise<Array<string | null>> {
  const [clients, animals, appointments, users, reminders] = await Promise.all([
    prisma.client.findMany({ where: { organizationId, id: { in: idsOf(entries, "Client") } }, select: { id: true, firstName: true, lastName: true } }),
    prisma.animal.findMany({ where: { organizationId, id: { in: idsOf(entries, "Animal") } }, select: { id: true, name: true } }),
    prisma.appointment.findMany({ where: { organizationId, id: { in: idsOf(entries, "Appointment") } }, select: { id: true, animalName: true, clientName: true, date: true, start: true } }),
    prisma.user.findMany({ where: { organizationId, id: { in: idsOf(entries, "User") } }, select: { id: true, firstName: true, lastName: true } }),
    prisma.reminder.findMany({ where: { organizationId, id: { in: idsOf(entries, "Reminder") } }, select: { id: true, animal: { select: { name: true } }, client: { select: { firstName: true, lastName: true } } } }),
  ]);
  const clientNames = new Map(clients.map((client) => [client.id, `${client.firstName} ${client.lastName}`]));
  const animalNames = new Map(animals.map((animal) => [animal.id, animal.name]));
  const appointmentLabels = new Map(appointments.map((appointment) => [
    appointment.id,
    `${appointment.animalName || appointment.clientName} · ${dayFormat.format(appointment.date)} ${appointment.start.replace(":", "h")}`,
  ]));
  const userNames = new Map(users.map((user) => [user.id, `${user.firstName} ${user.lastName}`]));
  const reminderLabels = new Map(reminders.map((reminder) => [reminder.id, `${reminder.animal.name} · ${reminder.client.firstName} ${reminder.client.lastName}`]));

  return entries.map((entry) => {
    const metadata = record(entry.metadata);
    const id = entry.entityId ?? "";
    switch (entry.entityType) {
      case "Client": return clientNames.get(id) ?? "fiche supprimée depuis";
      case "Animal": return animalNames.get(id) ?? "fiche supprimée depuis";
      case "Reminder": return reminderLabels.get(id) ?? null;
      case "Appointment": {
        const label = appointmentLabels.get(id) ?? "rendez-vous supprimé depuis";
        const status = typeof metadata.status === "string" ? statusLabels[metadata.status] : undefined;
        return status ? `${label} → ${status}${metadata.automatic ? " (automatique)" : ""}` : label;
      }
      case "User": {
        const name = userNames.get(id) ?? "compte supprimé depuis";
        const change = userChange(metadata);
        return change ? `${name} : ${change}` : name;
      }
      case "BusinessProfile": {
        const section = typeof metadata.section === "string" ? settingsSections[metadata.section] : undefined;
        return section ?? null;
      }
      default: return null;
    }
  });
}
