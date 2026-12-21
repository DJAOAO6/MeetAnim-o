"use client";

import { Check } from "lucide-react";
import { Field, inputClassName } from "@/components/settings/settings-fields";
import { PaymentMethodIcon } from "@/components/ui/payment-method-icon";
import { PAYMENT_METHODS, cleanPaymentMethods, type PaymentMethodId } from "@/lib/payment-methods";

/** Moyens de paiement à cocher, et une phrase libre (demande de Loïc, 2026-12-21). */
export function PaymentMethodsField({ methods, note, onMethodsChange, onNoteChange }: {
  methods: string[];
  note: string;
  onMethodsChange: (methods: PaymentMethodId[]) => void;
  onNoteChange: (note: string) => void;
}) {
  const selected = cleanPaymentMethods(methods);

  function toggle(id: PaymentMethodId, checked: boolean) {
    onMethodsChange(cleanPaymentMethods(checked ? [...selected, id] : selected.filter((method) => method !== id)));
  }

  return (
    <div className="grid gap-4">
      <fieldset>
        <legend className="mb-1 text-sm font-semibold text-animeo-dark">Moyens de paiement acceptés</legend>
        <p className="mb-3 text-sm text-animeo-muted">Affichés sur votre page de réservation, dans « Infos pratiques ».</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {PAYMENT_METHODS.map((method) => {
            const checked = selected.includes(method.id);
            return (
              <label
                key={method.id}
                className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-3 text-sm transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-animeo ${checked ? "border-animeo bg-animeo-surface font-semibold text-animeo-dark ring-1 ring-animeo" : "border-animeo-border bg-animeo-surface text-animeo-muted hover:border-animeo-border-strong"}`}
              >
                <input type="checkbox" checked={checked} onChange={(event) => toggle(method.id, event.target.checked)} className="sr-only" />
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${checked ? "bg-animeo-soft text-animeo" : "bg-animeo-bg"}`}>
                  <PaymentMethodIcon method={method.id} className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">{method.label}</span>
                <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${checked ? "border-[var(--theme-action)] bg-[var(--theme-action)] text-white" : "border-animeo-border-strong"}`}>
                  {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <Field label="Votre précision sur le paiement" hint="Facultatif, affichée sous les moyens de paiement.">
        <input value={note} onChange={(event) => onNoteChange(event.target.value)} className={inputClassName} maxLength={200} placeholder="Ex. Je n’accepte pas la carte bancaire" />
      </Field>
    </div>
  );
}
