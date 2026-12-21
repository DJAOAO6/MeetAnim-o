-- Couleurs des lieux de rendez-vous, choisies par chaque compte pour son
-- agenda (au cabinet, à domicile, en secteur). Vide : couleur d'origine.
ALTER TABLE "AgendaPreferences"
  ADD COLUMN "cabinetColor" TEXT,
  ADD COLUMN "homeColor" TEXT,
  ADD COLUMN "sectorColor" TEXT;
