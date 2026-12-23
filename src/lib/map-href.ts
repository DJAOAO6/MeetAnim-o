/** Carte des clients, ouverte sur un client et, s'il vit ailleurs, sur le lieu de son animal. */
export function clientMapHref(clientId: string, placeId?: string): string {
  const params = new URLSearchParams({ client: clientId });
  if (placeId) params.set("emplacement", placeId);
  return `/dashboard/carte?${params}`;
}
