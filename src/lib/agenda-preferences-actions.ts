"use server";

import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { DEFAULT_AGENDA_DISPLAY, normalizeAgendaDisplay, type AgendaDisplay } from "@/lib/agenda-display";
import { normalizePlaceColors, normalizeServiceColors, ORIGINAL_PLACE_COLORS, type PlaceColors, type ServiceColors } from "@/lib/place-colors";
import { getServices } from "@/lib/services-actions";

/**
 * Affichage de l'agenda du compte connecté — et de lui seul : l'identifiant
 * vient de la session, jamais du navigateur. Rien en base = valeurs par
 * défaut, sans créer de ligne.
 */
export async function getAgendaDisplay(): Promise<AgendaDisplay> {
  const user = await requireUser();
  const row = await prisma.agendaPreferences.findUnique({ where: { userId: user.id } });
  return row ? normalizeAgendaDisplay(row) : DEFAULT_AGENDA_DISPLAY;
}

export type SaveAgendaDisplayResult = { ok: true; display: AgendaDisplay } | { ok: false; error: string };

/**
 * « Définir comme affichage par défaut ». Ce qui arrive du navigateur est
 * revalidé ici (valeurs admises, plage horaire dans le bon sens) avant
 * d'être écrit, jamais enregistré tel quel.
 */
export async function saveAgendaDisplayAction(input: AgendaDisplay): Promise<SaveAgendaDisplayResult> {
  const user = await requireUser();
  const display = normalizeAgendaDisplay(input);
  if (input.dayStart >= input.dayEnd) return { ok: false, error: "L’heure de fin doit suivre l’heure de début." };
  try {
    await prisma.agendaPreferences.upsert({ where: { userId: user.id }, create: { userId: user.id, ...display }, update: display });
  } catch (error) {
    console.error("[agenda] Échec de l'enregistrement de l'affichage", error);
    return { ok: false, error: "L’affichage n’a pas pu être enregistré. Réessayez dans un instant." };
  }
  return { ok: true, display };
}

/** Couleurs des lieux choisies par le compte connecté, pour tout l'espace professionnel. */
export async function getPlaceColors(): Promise<PlaceColors> {
  const user = await requireUser();
  const row = await prisma.agendaPreferences.findUnique({ where: { userId: user.id }, select: { cabinetColor: true, homeColor: true, sectorColor: true } });
  return row ? normalizePlaceColors({ cabinet: row.cabinetColor, home: row.homeColor, sector: row.sectorColor }) : ORIGINAL_PLACE_COLORS;
}

/** Enregistre les couleurs sans toucher aux autres réglages d'affichage. */
export async function savePlaceColorsAction(input: PlaceColors): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const colors = normalizePlaceColors(input);
  const data = { cabinetColor: colors.cabinet, homeColor: colors.home, sectorColor: colors.sector };
  try {
    await prisma.agendaPreferences.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
  } catch (error) {
    console.error("[agenda] Échec de l'enregistrement des couleurs", error);
    return { ok: false };
  }
  return { ok: true };
}

/** Couleurs par prestation du compte connecté ; aucune : la couleur du lieu. */
export async function getServiceColors(): Promise<ServiceColors> {
  const user = await requireUser();
  const row = await prisma.agendaPreferences.findUnique({ where: { userId: user.id }, select: { serviceColors: true } });
  return normalizeServiceColors(row?.serviceColors);
}

/** N'enregistre que des prestations de l'espace du compte, relues ici : jamais ce que le navigateur prétend. */
export async function saveServiceColorsAction(input: ServiceColors): Promise<{ ok: boolean }> {
  const user = await requireUser();
  try {
    const serviceColors = normalizeServiceColors(input, (await getServices()).map((service) => service.id));
    await prisma.agendaPreferences.upsert({ where: { userId: user.id }, create: { userId: user.id, serviceColors }, update: { serviceColors } });
  } catch (error) {
    console.error("[agenda] Échec de l'enregistrement des couleurs par prestation", error);
    return { ok: false };
  }
  return { ok: true };
}
