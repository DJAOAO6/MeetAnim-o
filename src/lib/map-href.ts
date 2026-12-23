/** L'adresse du rendez-vous est-elle celle du client ? Majuscules, accents et ponctuation ignorés. */
export function isClientAddress(location: string, clientAddress: string | null): boolean {
  const plain = (value: string) => ` ${value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  const address = plain(clientAddress ?? "");
  return address.trim() !== "" && plain(location).startsWith(address);
}

/** Carte des clients, ouverte sur un client et, s'il vit ailleurs, sur le lieu de son animal. */
export function clientMapHref(clientId: string, placeId?: string): string {
  const params = new URLSearchParams({ client: clientId });
  if (placeId) params.set("emplacement", placeId);
  return `/dashboard/carte?${params}`;
}
