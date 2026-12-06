-- Documents joints à la fiche d'un client (2026-12) : compte rendu ou
-- facture d'une séance, ou tout autre PDF ou image. Rattachés au client, et
-- si besoin à un animal et à une séance. Supprimer le client ne les efface
-- pas : ils restent, sous le nom de l'ancien client (formerClientName).
--
-- Remplace la coquille « AnimalDocument », que l'application n'a jamais
-- remplie (aucun écran ne créait de ligne, et elle ne portait pas de
-- fichier) : elle est supprimée plutôt que transformée.
DROP TABLE "AnimalDocument";

-- CreateEnum
CREATE TYPE "ClientDocumentKind" AS ENUM ('COMPTE_RENDU', 'FACTURE', 'AUTRE');

-- CreateTable
CREATE TABLE "ClientDocument" (
    "id" TEXT NOT NULL,
    "clientId" TEXT,
    "formerClientName" TEXT,
    "formerAnimalName" TEXT,
    "animalId" TEXT,
    "consultationId" TEXT,
    "kind" "ClientDocumentKind" NOT NULL DEFAULT 'AUTRE',
    "name" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "type" "DocumentType" NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organizationId" TEXT NOT NULL DEFAULT 'org-1002-pattes',

    CONSTRAINT "ClientDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClientDocument_clientId_idx" ON "ClientDocument"("clientId");

-- CreateIndex
CREATE INDEX "ClientDocument_animalId_idx" ON "ClientDocument"("animalId");

-- CreateIndex
CREATE INDEX "ClientDocument_consultationId_idx" ON "ClientDocument"("consultationId");

-- CreateIndex
CREATE INDEX "ClientDocument_organizationId_idx" ON "ClientDocument"("organizationId");

-- AddForeignKey
ALTER TABLE "ClientDocument" ADD CONSTRAINT "ClientDocument_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientDocument" ADD CONSTRAINT "ClientDocument_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientDocument" ADD CONSTRAINT "ClientDocument_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "Consultation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientDocument" ADD CONSTRAINT "ClientDocument_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientDocument" ADD CONSTRAINT "ClientDocument_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Même cloisonnement que les autres tables d'un espace (voir
-- 20260922170000_row_level_security).
ALTER TABLE "ClientDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClientDocument" FORCE ROW LEVEL SECURITY;
CREATE POLICY "cloisonnement_espace" ON "ClientDocument"
  USING (
    COALESCE(current_setting('app.organization_id', true), '') = ''
    OR "organizationId" = current_setting('app.organization_id', true)
  )
  WITH CHECK (
    COALESCE(current_setting('app.organization_id', true), '') = ''
    OR "organizationId" = current_setting('app.organization_id', true)
  );

-- Journal : ajout, modification et suppression d'un document joint.
ALTER TYPE "AuditAction" ADD VALUE 'CLIENT_DOCUMENT_ADDED';
ALTER TYPE "AuditAction" ADD VALUE 'CLIENT_DOCUMENT_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'CLIENT_DOCUMENT_DELETED';
