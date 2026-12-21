import { Banknote, Coins, CreditCard, Landmark, Signature, Smartphone, type LucideIcon } from "lucide-react";
import type { PaymentMethodId } from "@/lib/payment-methods";

const icons: Record<PaymentMethodId, LucideIcon> = {
  cash: Banknote,
  cheque: Signature,
  transfer: Landmark,
  card: CreditCard,
  mobile: Smartphone,
  instalments: Coins,
};

/** La même icône dans les réglages et sur la page de réservation. */
export function PaymentMethodIcon({ method, className = "h-4 w-4" }: { method: PaymentMethodId; className?: string }) {
  const Icon = icons[method];
  return <Icon aria-hidden="true" className={className} strokeWidth={1.75} />;
}
