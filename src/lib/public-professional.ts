import "server-only";

import { serviceAreaOf } from "@/lib/service-area";
import type { PublicProfessional } from "@/data/public-booking";
import { getAvailability, getBusinessProfile } from "@/lib/business-profile-actions";
import { getPublicServices } from "@/lib/services-actions";
import { getPublicZones } from "@/lib/tours";
import { formatPublicOpeningHours } from "@/lib/public-hours";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";
import { dbForSlug, moduleOpenFor, readDb } from "@/lib/organization";
import { getPlannedInterventions } from "@/lib/interventions-data";
import { parisDateId } from "@/lib/paris-time";
import { safeHttpUrl } from "@/lib/public-links";
import { geocodeAddress } from "@/lib/geocoding";

// Adresses du cabinet que le géocodeur n'a pas su placer : on ne le
// réinterroge pas à chaque visite de la page publique.
const unlocatedAddresses = new Map<string, number>();
const RETRY_AFTER_MS = 6 * 60 * 60 * 1000;

/**
 * Un cabinet enregistré sans coordonnées (profil antérieur au géocodage, ou
 * service de géocodage indisponible ce jour-là) n'avait ni carte ni
 * itinéraire sur sa page publique. On le localise à la première visite et on
 * garde le résultat.
 */
async function locateCabinet(
  db: Awaited<ReturnType<typeof dbForSlug>> | undefined,
  profile: { address: string; postalCode: string; city: string; latitude: number | null; longitude: number | null },
): Promise<{ latitude: number | null; longitude: number | null }> {
  if (profile.latitude != null && profile.longitude != null) return profile;
  const query = `${profile.address} ${profile.postalCode} ${profile.city}`.trim();
  if (!profile.address.trim() || !query) return profile;
  const failedAt = unlocatedAddresses.get(query);
  if (failedAt && Date.now() - failedAt < RETRY_AFTER_MS) return profile;
  const geocoded = await geocodeAddress(query);
  if (!geocoded) {
    unlocatedAddresses.set(query, Date.now());
    return profile;
  }
  unlocatedAddresses.delete(query);
  if (db) {
    await db.businessProfile.updateMany({ data: { latitude: geocoded.latitude, longitude: geocoded.longitude } }).catch(() => undefined);
  }
  return { latitude: geocoded.latitude, longitude: geocoded.longitude };
}

/**
 * Données publiques du professionnel, partagées par la page de réservation et
 * par l'aperçu de l'éditeur : l'aperçu doit montrer exactement ce que verront
 * les clients, ce qui n'est vrai que si les deux lisent la même source.
 *
 * `slug` absent = on ne vérifie pas la correspondance (cas de l'éditeur, qui
 * travaille sur son propre profil).
 */
export async function loadPublicProfessional(slug?: string): Promise<PublicProfessional | null> {
  // Avec un lien, c'est lui qui désigne le cabinet — un lien inconnu ne mène
  // à rien. Sans lien (aperçu de l'éditeur), c'est celui du compte connecté.
  const db = slug === undefined ? undefined : await dbForSlug(slug) ?? null;
  if (db === null) return null;

  const profile = await getBusinessProfile(db);
  if (slug !== undefined && profile.slug !== slug) return null;

  const [services, zones, availability] = await Promise.all([getPublicServices(db), getPublicZones(db), getAvailability(db)]);
  // Secteurs d'intervention : une intervention publiée à venir fait
  // demander l'adresse avant la date, pour proposer les bons créneaux.
  const sectorDb = db ?? await readDb();
  const today = parisDateId();
  const hasInterventions = (await moduleOpenFor(sectorDb, "TOURS"))
    && (await getPlannedInterventions(sectorDb, { publishedOnly: true })).some((item) =>
      item.recurrence === "Une seule fois" ? (item.dateId ?? "") >= today : !item.recurrenceUntil || item.recurrenceUntil >= today);
  // Ce que le professionnel a choisi de masquer ne quitte pas le serveur :
  // cacher à l'écran ne suffisait pas, la page reçue par n'importe quel
  // visiteur contenait tout (audit 2026-10, SEC-15). Adresse masquée : il
  // reste la ville, assez pour choisir « au cabinet » ; la rue arrive au
  // client par l'e-mail de confirmation.
  const showAddress = profile.showAddressPublicly;
  const cabinet = showAddress ? await locateCabinet(db, profile) : { latitude: null, longitude: null };
  // Réseaux masqués : rien ne part. Affichés : seulement des liens http(s),
  // relus ici aussi car des valeurs antérieures à cette règle sont en base.
  const socialLink = (value: string | null) => (profile.showSocialsPublicly ? safeHttpUrl(value) : null);
  return {
    slug: profile.slug,
    firstName: profile.firstName,
    lastName: profile.lastName,
    profession: profile.profession,
    company: profile.company,
    bio: profile.bio,
    location: profile.location,
    serviceArea: serviceAreaOf(profile),
    cabinetAddress: showAddress ? profile.address : "",
    cabinetPostalCode: showAddress ? profile.postalCode : "",
    cabinetCity: profile.city,
    cabinetLatitude: cabinet.latitude,
    cabinetLongitude: cabinet.longitude,
    color: profile.publicColor,
    logo: profile.logo,
    photo: profile.photo,
    phone: profile.showPhonePublicly ? profile.phone : "",
    practiceMode: profile.practiceMode,
    cabinetAvailable: profile.cabinetAvailable,
    homeAvailable: profile.homeAvailable,
    services,
    zones,
    tagline: profile.tagline,
    coverPicture: profile.coverPicture,
    website: socialLink(profile.website),
    facebook: socialLink(profile.facebook),
    instagram: socialLink(profile.instagram),
    linkedin: socialLink(profile.linkedin),
    // Toujours public s'il est renseigné (décision du 2026-12-15).
    email: profile.email.trim(),
    registrationNumber: profile.registrationNumber,
    paymentMethods: profile.showPaymentsPublicly ? profile.paymentMethods : [],
    acceptedPayments: profile.showPaymentsPublicly ? profile.acceptedPayments : null,
    cabinetName: profile.cabinetName,
    cabinetInstructions: profile.cabinetInstructions,
    parkingInformation: profile.parkingInformation,
    accessibilityInformation: profile.accessibilityInformation,
    showPhonePublicly: profile.showPhonePublicly,
    showAddressPublicly: profile.showAddressPublicly,
    showHoursPublicly: profile.showHoursPublicly,
    showSocialsPublicly: profile.showSocialsPublicly,
    showPaymentsPublicly: profile.showPaymentsPublicly,
    openingHours: formatPublicOpeningHours(availability, {
      cabinet: hasCabinet(profile.practiceMode) && profile.cabinetAvailable,
      home: visitsHomes(profile.practiceMode) && profile.homeAvailable,
    }),
    availabilityMessage: availability.publicMessage?.trim() || undefined,
    allowMultipleSlots: availability.allowMultipleSlotRequests ?? false,
    hasInterventions,
  };
}

