"use client";

import { Check, CreditCard, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Toggle, inputClassName } from "@/components/settings/settings-fields";
import { InfoNote, SettingsBlock, VisibilityBadge } from "@/components/settings/settings-blocks";
import { PaymentMethodIcon } from "@/components/ui/payment-method-icon";
import { PAYMENT_METHODS, cleanPaymentMethods, type PaymentMethodId } from "@/lib/payment-methods";
import type { PublicVisibility } from "@/lib/public-visibility";

/** Moyens de paiement : ce que lit le client, puis les cases à cocher à la demande. */
export function PaymentMethodsField({ methods, note, shown, visibility, editing, visibilityAction, onEdit, onMethodsChange, onNoteChange, onShownChange }: {
  methods: string[];
  note: string;
  shown: boolean;
  visibility: PublicVisibility;
  editing: boolean;
  /** Bouton vers le réglage qui empêche l'affichage, s'il est ailleurs. */
  visibilityAction?: React.ReactNode;
  onEdit: (open: boolean) => void;
  onMethodsChange: (methods: PaymentMethodId[]) => void;
  onNoteChange: (note: string) => void;
  onShownChange: (shown: boolean) => void;
}) {
  const selected = cleanPaymentMethods(methods);
  const chosen = PAYMENT_METHODS.filter((method) => selected.includes(method.id));

  function toggle(id: PaymentMethodId, checked: boolean) {
    onMethodsChange(cleanPaymentMethods(checked ? [...selected, id] : selected.filter((method) => method !== id)));
  }

  return (
    <SettingsBlock
      id="public-payments"
      icon={Wallet}
      title="Moyens de paiement"
      description="Comment vos clients pourront vous régler sur place."
      action={editing
        ? <Button type="button" variant="secondary" onClick={() => onEdit(false)} icon={<Check aria-hidden="true" className="h-4 w-4" />}>Terminer</Button>
        : <Button type="button" variant="secondary" onClick={() => onEdit(true)} icon={<Wallet aria-hidden="true" className="h-4 w-4" />}>Choisir les moyens de paiement</Button>}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <VisibilityBadge state={visibility.state} />
        <p className="text-sm text-animeo-muted">{visibility.reason}</p>
        {visibilityAction}
      </div>

      {editing ? (
        <div className="mt-4 grid gap-4">
          <fieldset>
            <legend className="mb-3 text-sm font-semibold text-animeo-dark">Moyens de paiement acceptés</legend>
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
      ) : (
        <div className="mt-4">
          {chosen.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label="Moyens de paiement choisis">
              {chosen.map((method) => (
                <li key={method.id} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-animeo-bg px-3 text-sm font-medium text-animeo-dark">
                  <PaymentMethodIcon method={method.id} className="h-4 w-4 text-animeo" />
                  {method.label}
                </li>
              ))}
            </ul>
          ) : null}
          {note.trim() ? <p className="mt-2 break-words text-sm text-animeo-text">« {note.trim()} »</p> : null}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Toggle checked={shown} onChange={onShownChange} label="Afficher mes moyens de paiement" />
      </div>
      <div className="mt-3">
        <InfoNote icon={CreditCard}>Simple information : 1002 Pattes n’encaisse rien en ligne, vos clients vous règlent directement.</InfoNote>
      </div>
    </SettingsBlock>
  );
}
