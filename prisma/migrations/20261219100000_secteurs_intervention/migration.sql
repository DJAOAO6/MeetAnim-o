-- Secteurs d'intervention (refonte des Tournées, 2026-12).
-- Ajouts uniquement : aucune colonne ni donnée existante n'est modifiée.
-- Les tournées existantes restent publiées et prioritaires, donc se
-- comportent exactement comme avant.

CREATE TYPE "ZoneKind" AS ENUM ('RADIUS', 'COMMUNE', 'DEPARTEMENT', 'REGION');
CREATE TYPE "InterventionPolicy" AS ENUM ('PRIORITY', 'EXCLUSIVE');

ALTER TABLE "Zone"
  ADD COLUMN "kind" "ZoneKind",
  ADD COLUMN "officialCode" TEXT,
  ADD COLUMN "geometry" JSONB,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "archivedAt" TIMESTAMP(3);

ALTER TABLE "Tour"
  ADD COLUMN "published" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "policy" "InterventionPolicy" NOT NULL DEFAULT 'PRIORITY',
  ADD COLUMN "recurrenceUntil" TEXT,
  ADD COLUMN "skippedDates" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "zoneVersion" INTEGER,
  ADD COLUMN "perimeterSnapshot" JSONB;

ALTER TABLE "Appointment" ADD COLUMN "interventionId" TEXT;
CREATE INDEX "Appointment_interventionId_idx" ON "Appointment"("interventionId");
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_interventionId_fkey"
  FOREIGN KEY ("interventionId") REFERENCES "Tour"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Retour arrière (à la main, si besoin) :
--   ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_interventionId_fkey";
--   DROP INDEX "Appointment_interventionId_idx";
--   ALTER TABLE "Appointment" DROP COLUMN "interventionId";
--   ALTER TABLE "Tour" DROP COLUMN "published", DROP COLUMN "policy", DROP COLUMN "recurrenceUntil",
--     DROP COLUMN "skippedDates", DROP COLUMN "zoneVersion", DROP COLUMN "perimeterSnapshot";
--   ALTER TABLE "Zone" DROP COLUMN "kind", DROP COLUMN "officialCode", DROP COLUMN "geometry",
--     DROP COLUMN "version", DROP COLUMN "archivedAt";
--   DROP TYPE "InterventionPolicy"; DROP TYPE "ZoneKind";
