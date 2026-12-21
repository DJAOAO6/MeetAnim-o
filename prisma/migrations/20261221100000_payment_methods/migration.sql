-- Moyens de paiement cochés par le professionnel (page de réservation, « Infos
-- pratiques »). acceptedPayments reste : c'est sa phrase libre, affichée dessous.
ALTER TABLE "BusinessProfile" ADD COLUMN "paymentMethods" TEXT[] DEFAULT ARRAY[]::TEXT[];
