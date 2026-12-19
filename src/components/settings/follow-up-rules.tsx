"use client";

import { MailCheck, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { FOLLOW_UP_MAX, FOLLOW_UP_UNITS, MAX_FOLLOW_UP_MESSAGE_LENGTH, MAX_FOLLOW_UP_RULES, delayText, fillFollowUpTemplate } from "@/lib/follow-up-rules";
import type { FollowUpRule, FollowUpUnit } from "@/data/settings";

function newRuleId(): string {
  return `f-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const DEFAULT_MESSAGE = "Bonjour [Prénom],\n\nIl y a [Durée], [Animal] a eu sa séance. C’est le bon moment pour un suivi : vous pouvez réserver ici : [Lien de réservation]\n\nÀ bientôt !";

/**
 * Relances après séance (2026-12) : jusqu'à trois, chacune avec son délai
 * et son message ; elles s'arrêtent dès qu'un rendez-vous est pris.
 */
export function FollowUpRules({ rules, bookingOrigin, slug, onChange }: { rules: FollowUpRule[]; bookingOrigin: string; slug: string; onChange: (rules: FollowUpRule[]) => void }) {
  const update = (id: string, patch: Partial<FollowUpRule>) => onChange(rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  const remove = (id: string) => onChange(rules.filter((rule) => rule.id !== id));
  const add = () => {
    // Une ligne vide à remplir : le professionnel tape son délai.
    const last = rules[rules.length - 1];
    onChange([...rules, { id: newRuleId(), amount: last ? Math.min(FOLLOW_UP_MAX[last.unit], last.amount * 2) : 6, unit: last?.unit ?? "mois", message: last?.message || DEFAULT_MESSAGE }]);
  };

  return (
    <div className="space-y-3" data-testid="follow-up-rules">
      {rules.length === 0 ? (
        <p className="rounded-xl border border-dashed border-animeo-border-strong px-4 py-5 text-center text-sm text-animeo-muted">Aucune relance : vos clients ne reçoivent rien après leur séance.</p>
      ) : null}
      {rules.map((rule, index) => {
        const preview = fillFollowUpTemplate(rule.message, { firstName: "Marie", animalName: "Luna", delay: delayText(rule), bookingUrl: `${bookingOrigin}/reserver/${slug}` });
        return (
          <div key={rule.id} className="rounded-xl border border-animeo-border bg-animeo-surface p-3 sm:p-4" data-testid="follow-up-rule">
            <div className="flex flex-wrap items-end gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-animeo-soft text-animeo" aria-hidden="true"><MailCheck className="h-5 w-5" /></span>
              <fieldset className="min-w-[240px] flex-1">
                <legend className="mb-1 block text-xs font-semibold text-animeo-muted">Relance {index + 1} : combien de temps après la séance</legend>
                <div className="flex gap-2">
                  <input type="number" inputMode="numeric" min={1} max={FOLLOW_UP_MAX[rule.unit]} value={rule.amount} onChange={(event) => { const value = Math.round(Number(event.target.value)); if (value >= 1) update(rule.id, { amount: Math.min(FOLLOW_UP_MAX[rule.unit], value) }); }} aria-label={`Relance ${index + 1} : nombre`} className={`${inputClassName} w-24`} />
                  <select value={rule.unit} onChange={(event) => { const unit = event.target.value as FollowUpUnit; update(rule.id, { unit, amount: Math.min(FOLLOW_UP_MAX[unit], rule.amount) }); }} aria-label={`Relance ${index + 1} : unité`} className={inputClassName}>
                    {FOLLOW_UP_UNITS.map((unit) => <option key={unit} value={unit}>{unit} après la séance</option>)}
                  </select>
                </div>
              </fieldset>
              <IconButton label={`Supprimer la relance ${index + 1}`} tooltip="Supprimer" variant="danger" onClick={() => remove(rule.id)}>
                <Trash2 aria-hidden="true" className="h-5 w-5" />
              </IconButton>
            </div>
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-animeo-muted">Message de la relance {index + 1}</span>
                <textarea value={rule.message} maxLength={MAX_FOLLOW_UP_MESSAGE_LENGTH} onChange={(event) => update(rule.id, { message: event.target.value })} className={`${textareaClassName} min-h-40`} />
              </label>
              <div>
                <p className="mb-1 text-xs font-semibold text-animeo-muted">Aperçu</p>
                <div className="min-h-40 whitespace-pre-wrap rounded-xl bg-animeo-soft p-4 text-sm leading-6 text-animeo-dark">{preview || "Message vide : le message habituel sera utilisé."}</div>
              </div>
            </div>
          </div>
        );
      })}
      {rules.length < MAX_FOLLOW_UP_RULES ? (
        <Button type="button" variant="secondary" icon={<Plus aria-hidden="true" className="h-4 w-4" />} onClick={add}>Ajouter une relance</Button>
      ) : (
        <p className="text-xs text-animeo-muted">{MAX_FOLLOW_UP_RULES} relances au plus.</p>
      )}
      <p className="text-xs text-animeo-muted">Repères remplacés à l’envoi : [Prénom], [Animal], [Durée], [Lien de réservation].</p>
    </div>
  );
}
