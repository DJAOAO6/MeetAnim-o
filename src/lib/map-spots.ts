import "server-only";
import type { currentDb } from "@/lib/organization";
import { clientMapHref } from "@/lib/map-href";

type Db = Awaited<ReturnType<typeof currentDb>>;

/** Liens vers la carte d'un client : le sien, et celui de chacun de ses animaux (null : aucune position connue). */
export type ClientMapLinks = { client: string | null; animals: Record<string, string | null>; address: string | null; point: { lat: number; lng: number } | null };

/**
 * Où la carte des clients montre chaque client, avec les mêmes règles qu'elle
 * (map-clients.ts) : le lieu de l'animal s'il est localisé, sinon l'adresse du
 * client, sinon son dernier rendez-vous à domicile localisé. Un client archivé
 * n'est pas sur la carte. `db` est celui de l'espace courant : jamais le
 * client d'un autre compte.
 */
export async function getClientMapLinks(db: Db, clientIds: string[]): Promise<Map<string, ClientMapLinks>> {
  if (clientIds.length === 0) return new Map();
  const clients = await db.client.findMany({
    where: { id: { in: clientIds }, archivedAt: null },
    select: {
      id: true, latitude: true, longitude: true, address: true,
      animals: { select: { id: true, place: { select: { id: true, latitude: true, longitude: true } } } },
      appointments: { where: { mode: "DOMICILE", latitude: { not: null }, longitude: { not: null } }, take: 1, select: { id: true } },
    },
  });
  return new Map(clients.map((client) => {
    const home = (client.latitude != null && client.longitude != null) || client.appointments.length > 0 ? clientMapHref(client.id) : null;
    const animals: Record<string, string | null> = {};
    let place: string | null = null;
    for (const animal of client.animals) {
      const located = animal.place?.latitude != null && animal.place.longitude != null ? clientMapHref(client.id, animal.place.id) : null;
      place ??= located;
      animals[animal.id] = located ?? home;
    }
    return [client.id, { client: home ?? place, animals, address: client.address, point: client.latitude != null && client.longitude != null ? { lat: client.latitude, lng: client.longitude } : null }];
  }));
}
