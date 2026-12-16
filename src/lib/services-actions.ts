"use server";

import { revalidatePath } from "next/cache";
import type { ScopedPrismaClient } from "@/lib/db";
import { currentDb, readDb } from "@/lib/organization";
import { logSettingsChange } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import type { AnimalType, ServiceSettings, TravelFeeMode } from "@/data/settings";
import type { PublicAnimalType, PublicService } from "@/data/public-booking";
import type { Prisma, TravelFeeMode as DbTravelFeeMode } from "@/generated/prisma/client";
import { getBusinessProfile } from "@/lib/business-profile-actions";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";
import { imageProblem } from "@/lib/images/validate-image";
import { defaultServicePhotoBySpecies } from "@/data/service-photos";

const dbTravelFeeMode: Record<TravelFeeMode, DbTravelFeeMode> = { fixed: "FIXED", zone: "ZONE", kilometric: "KILOMETRIC" };
const travelFeeModeLabel: Record<DbTravelFeeMode, TravelFeeMode> = { FIXED: "fixed", ZONE: "zone", KILOMETRIC: "kilometric" };

type ServiceRow = {
  id: string;
  name: string;
  description: string;
  duration: number;
  animals: string[];
  cabinetEnabled: boolean;
  cabinetPrice: number;
  homeEnabled: boolean;
  homePrice: number;
  travelFeesEnabled: boolean;
  travelFeeMode: DbTravelFeeMode;
  fixedTravelFee: number;
  zoneFees: Prisma.JsonValue;
  kilometricRate: number;
  suggestedReminder: string;
  active: boolean;
  photoUrl: string | null;
};

function toServiceSettings(row: ServiceRow): ServiceSettings {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    duration: row.duration,
    animals: row.animals as AnimalType[],
    cabinetEnabled: row.cabinetEnabled,
    cabinetPrice: row.cabinetPrice,
    homeEnabled: row.homeEnabled,
    homePrice: row.homePrice,
    travelFeesEnabled: row.travelFeesEnabled,
    travelFeeMode: travelFeeModeLabel[row.travelFeeMode],
    fixedTravelFee: row.fixedTravelFee,
    zoneFees: (row.zoneFees as Record<string, number> | null) ?? {},
    kilometricRate: row.kilometricRate,
    suggestedReminder: row.suggestedReminder as ServiceSettings["suggestedReminder"],
    active: row.active,
    photoUrl: row.photoUrl,
  };
}

function toServiceData(service: Omit<ServiceSettings, "id">) {
  return {
    name: service.name,
    description: service.description,
    duration: service.duration,
    animals: service.animals,
    cabinetEnabled: service.cabinetEnabled,
    cabinetPrice: service.cabinetPrice,
    homeEnabled: service.homeEnabled,
    homePrice: service.homePrice,
    travelFeesEnabled: service.travelFeesEnabled,
    travelFeeMode: dbTravelFeeMode[service.travelFeeMode],
    fixedTravelFee: service.fixedTravelFee,
    zoneFees: service.zoneFees as Prisma.InputJsonValue,
    kilometricRate: service.kilometricRate,
    suggestedReminder: service.suggestedReminder,
    active: service.active,
    photoUrl: service.photoUrl,
  };
}

/**
 * Les prestations du cabinet, dans l'ordre de leur création. Un cabinet qui
 * n'en a encore aucune n'en reçoit pas d'office : les prestations de
 * démonstration d'un autre professionnel n'ont rien à faire dans son espace
 * — ni sur sa page de réservation.
 */
export async function getServices(scoped?: ScopedPrismaClient): Promise<ServiceSettings[]> {
  // Lues aussi par la page de réservation, qui désigne son cabinet par le
  // lien suivi.
  const db = scoped ?? await readDb();
  // Départage par identifiant : des prestations créées au même instant
  // (import, démonstration) gardaient sinon un ordre au hasard des écritures.
  const rows = await db.service.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return rows.map(toServiceSettings);
}

/**
 * Vue publique (page de réservation) : uniquement les prestations actives,
 * mise en forme adaptée au flux de réservation (espèces, tarifs, photo). Le
 * mode "kilometric" n'a pas d'équivalent dans le flux public (aucune distance
 * n'y est calculée automatiquement) : il est présenté comme "aucun frais"
 * plutôt que d'afficher un montant erroné.
 */
export async function getPublicServices(scoped?: ScopedPrismaClient): Promise<PublicService[]> {
  const services = await getServices(scoped);
  return services.filter((service) => service.active).map(toPublicService);
}

function toPublicService(service: ServiceSettings): PublicService {
  const feeMode = !service.travelFeesEnabled || service.travelFeeMode === "kilometric" ? "none" : service.travelFeeMode;
  return {
    id: service.id,
    name: service.name,
    description: service.description,
    duration: service.duration,
    animalTypes: service.animals as PublicAnimalType[],
    cabinetEnabled: service.cabinetEnabled,
    cabinetPrice: service.cabinetPrice,
    homeEnabled: service.homeEnabled,
    homePrice: service.homePrice,
    travelFeeMode: feeMode,
    fixedTravelFee: feeMode === "fixed" ? service.fixedTravelFee : 0,
    zoneFees: feeMode === "zone" ? service.zoneFees : {},
    photoUrl: service.photoUrl ?? undefined,
  };
}

async function revalidateServicePages() {
  const db = await currentDb();
  revalidatePath("/dashboard/parametres");
  const profile = await db.businessProfile.findFirst({ select: { slug: true } });
  if (profile) revalidatePath(`/reserver/${profile.slug}`);
}

export type ServiceActionResult = { ok: true; service: ServiceSettings } | { ok: false; error: string };

export async function saveServiceAction(input: ServiceSettings): Promise<ServiceActionResult> {
  const user = await requireUser();
  const db = await currentDb();
  if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) {
    return { ok: false, error: "Vous n'avez pas la permission de modifier les prestations." };
  }

  const name = input.name.trim();
  if (!name) return { ok: false, error: "Le nom de la prestation est requis." };

  // Une prestation ne peut pas être proposée dans un mode qui n'est pas
  // pratiqué. Le formulaire ne l'offre déjà plus ; ici, c'est la garantie
  // que rien ne reste coché en base après un changement de mode d'exercice.
  const { practiceMode } = await getBusinessProfile();
  const cabinetEnabled = input.cabinetEnabled && hasCabinet(practiceMode);
  const homeEnabled = input.homeEnabled && visitsHomes(practiceMode);
  if (!cabinetEnabled && !homeEnabled) return { ok: false, error: "Activez au moins un mode de consultation." };
  if (input.animals.length === 0) return { ok: false, error: "Sélectionnez au moins une espèce." };

  const existing = input.id ? await db.service.findUnique({ where: { id: input.id } }) : null;
  // Photo contrôlée côté serveur (SEC-22), sauf celle déjà enregistrée.
  if (input.photoUrl !== existing?.photoUrl) {
    const photoError = imageProblem(input.photoUrl, { maxChars: 800_000, allowedUrls: Object.values(defaultServicePhotoBySpecies) });
    if (photoError) return { ok: false, error: photoError };
  }
  const data = toServiceData({ ...input, name, cabinetEnabled, homeEnabled });
  const row = existing
    ? await db.service.update({ where: { id: input.id }, data })
    : await db.service.create({ data });

  await revalidateServicePages();

  await logSettingsChange("service");
  return { ok: true, service: toServiceSettings(row) };
}

export type DeleteServiceResult = { ok: true } | { ok: false; error: string };

export async function deleteServiceAction(id: string): Promise<DeleteServiceResult> {
  const user = await requireUser();
  const db = await currentDb();
  if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) {
    return { ok: false, error: "Vous n'avez pas la permission de supprimer une prestation." };
  }

  // Introuvable : soit elle vient d'être supprimée, soit elle appartient à
  // un autre cabinet — dans les deux cas, un message clair plutôt qu'une
  // erreur brute.
  const existing = await db.service.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return { ok: false, error: "Cette prestation n'existe plus." };

  await db.service.delete({ where: { id } });
  await revalidateServicePages();

  await logSettingsChange("service-deleted");
  return { ok: true };
}
