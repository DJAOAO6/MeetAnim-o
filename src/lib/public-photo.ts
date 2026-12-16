import { createHash } from "node:crypto";

/**
 * Photo du professionnel servie par une adresse (et non en data:, que Gmail
 * retire) : pour les e-mails aux clients. Voir /reserver/[slug]/photo.
 */

export type PublicPhoto = { contentType: "image/jpeg" | "image/png" | "image/webp"; bytes: Buffer; version: string };

const SIGNATURES: Array<{ contentType: PublicPhoto["contentType"]; matches: (bytes: Buffer) => boolean }> = [
  { contentType: "image/jpeg", matches: (bytes) => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  { contentType: "image/png", matches: (bytes) => bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { contentType: "image/webp", matches: (bytes) => bytes.length > 12 && bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP" },
];

/**
 * Une image enregistrée en data: (JPEG, PNG ou WebP), décodée et vérifiée sur
 * ses premiers octets : le type annoncé doit être le vrai. Tout le reste
 * (SVG, adresse externe, texte) : null. Jamais de redirection vers ailleurs.
 */
export function decodePublicPhoto(value: string | null | undefined): PublicPhoto | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec((value ?? "").trim());
  if (!match) return null;
  const bytes = Buffer.from(match[2], "base64");
  const signature = SIGNATURES.find((candidate) => candidate.matches(bytes));
  if (!signature || signature.contentType !== match[1]) return null;
  return { contentType: signature.contentType, bytes, version: createHash("sha256").update(bytes).digest("hex").slice(0, 12) };
}

/** La photo, à défaut le logo ; null s'il n'y a que les initiales. */
export function publicPhotoOf(profile: { photo?: string | null; logo?: string | null }): PublicPhoto | null {
  return decodePublicPhoto(profile.photo) ?? decodePublicPhoto(profile.logo);
}
