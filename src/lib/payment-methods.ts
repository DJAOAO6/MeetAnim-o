/** Moyens de paiement qu'un professionnel peut cocher, dans l'ordre d'affichage. */
export const PAYMENT_METHODS = [
  { id: "cash", label: "Espèces" },
  { id: "cheque", label: "Chèque" },
  { id: "transfer", label: "Virement" },
  { id: "card", label: "Carte bancaire" },
  { id: "mobile", label: "Paiement mobile" },
  { id: "instalments", label: "En plusieurs fois" },
] as const;

export type PaymentMethodId = (typeof PAYMENT_METHODS)[number]["id"];

/** Ne garde que les moyens connus, sans doublon, dans l'ordre de la liste. */
export function cleanPaymentMethods(value: unknown): PaymentMethodId[] {
  if (!Array.isArray(value)) return [];
  return PAYMENT_METHODS.map((method) => method.id).filter((id) => value.includes(id));
}
