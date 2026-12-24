-- Couleur des rendez-vous par prestation, choisie par chaque compte pour son
-- agenda : { "<identifiant de la prestation>": "#rrggbb" }. Vide : la couleur
-- du lieu. Colonne facultative, rien d'existant n'est modifié.
ALTER TABLE "AgendaPreferences" ADD COLUMN "serviceColors" JSONB;
