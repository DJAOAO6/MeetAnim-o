-- E-mails automatiques déjà envoyés (2026-12) : récap du lendemain au
-- professionnel et rappels de rendez-vous réglables. Table nouvelle, rien
-- n'est modifié ni supprimé ailleurs.

-- CreateTable
CREATE TABLE "SentNotification" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "organizationId" TEXT NOT NULL DEFAULT 'org-1002-pattes',

    CONSTRAINT "SentNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SentNotification_organizationId_kind_key_key" ON "SentNotification"("organizationId", "kind", "key");

-- CreateIndex
CREATE INDEX "SentNotification_organizationId_idx" ON "SentNotification"("organizationId");

-- AddForeignKey
ALTER TABLE "SentNotification" ADD CONSTRAINT "SentNotification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Même cloisonnement que les autres tables d'un espace (voir
-- 20260922170000_row_level_security).
ALTER TABLE "SentNotification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SentNotification" FORCE ROW LEVEL SECURITY;
CREATE POLICY "cloisonnement_espace" ON "SentNotification"
  USING (
    COALESCE(current_setting('app.organization_id', true), '') = ''
    OR "organizationId" = current_setting('app.organization_id', true)
  )
  WITH CHECK (
    COALESCE(current_setting('app.organization_id', true), '') = ''
    OR "organizationId" = current_setting('app.organization_id', true)
  );
