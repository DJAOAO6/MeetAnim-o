"use client";

import { useId, useState } from "react";
import { BellRing, MessageSquareText, Plus, Trash2, User, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { MAX_REMINDER_HOURS, MAX_REMINDER_MESSAGE_LENGTH, MAX_REMINDER_RULES, REMINDER_RECIPIENT_LABELS } from "@/lib/appointment-reminders";
import type { AppointmentReminderRule, ReminderRecipient } from "@/data/settings";

function newRuleId(): string {
  return `r-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Rappels automatiques avant rendez-vous (2026-12) : autant que le
 * professionnel en veut (5 au plus), chacun avec son délai, son destinataire
 * et un mot facultatif.
 */
export function AppointmentReminderRules({ rules, onChange }: { rules: AppointmentReminderRule[]; onChange: (rules: AppointmentReminderRule[]) => void }) {
  const sorted = rules;
  const update = (id: string, patch: Partial<AppointmentReminderRule>) => onChange(rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  const remove = (id: string) => onChange(rules.filter((rule) => rule.id !== id));
  const add = () => {
    const used = new Set(rules.filter((rule) => rule.recipient === "client").map((rule) => rule.hoursBefore));
    const hours = [24, 48, 2, 72, 168, 12, 4].find((value) => !used.has(value)) ?? 24;
    onChange([...rules, { id: newRuleId(), hoursBefore: hours, recipient: "client", message: "" }]);
  };

  return (
    <div className="space-y-3" data-testid="reminder-rules">
      {sorted.length === 0 ? (
        <p className="rounded-xl border border-dashed border-animeo-border-strong px-4 py-5 text-center text-sm text-animeo-muted">Aucun rappel automatique : vos clients ne reçoivent pas de rappel avant leur rendez-vous.</p>
      ) : null}
      {sorted.map((rule, index) => (
        <RuleRow key={rule.id} rule={rule} index={index} onChange={(patch) => update(rule.id, patch)} onRemove={() => remove(rule.id)} />
      ))}
      {rules.length < MAX_REMINDER_RULES ? (
        <Button type="button" variant="secondary" icon={<Plus aria-hidden="true" className="h-4 w-4" />} onClick={add}>Ajouter un rappel</Button>
      ) : (
        <p className="text-xs text-animeo-muted">{MAX_REMINDER_RULES} rappels au plus.</p>
      )}
    </div>
  );
}

function RuleRow({ rule, index, onChange, onRemove }: { rule: AppointmentReminderRule; index: number; onChange: (patch: Partial<AppointmentReminderRule>) => void; onRemove: () => void }) {
  const id = useId();
  const [showMessage, setShowMessage] = useState(Boolean(rule.message));
  // Le délai se tape librement : un nombre, en heures ou en jours.
  const [unit, setUnit] = useState<"heures" | "jours">(rule.hoursBefore % 24 === 0 ? "jours" : "heures");
  const factor = unit === "jours" ? 24 : 1;
  const amount = Math.max(1, Math.round(rule.hoursBefore / factor));
  const setAmount = (value: number, nextFactor = factor) => {
    if (!Number.isFinite(value) || value < 1) return;
    onChange({ hoursBefore: Math.min(MAX_REMINDER_HOURS, Math.round(value) * nextFactor) });
  };
  const RecipientIcon = rule.recipient === "client" ? UserRound : User;
  return (
    <div className="rounded-xl border border-animeo-border bg-animeo-surface p-3 sm:p-4" data-testid="reminder-rule">
      <div className="flex flex-wrap items-end gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-animeo-soft text-animeo" aria-hidden="true"><BellRing className="h-5 w-5" /></span>
        <fieldset className="min-w-[220px] flex-1">
          <legend className="mb-1 block text-xs font-semibold text-animeo-muted">Rappel {index + 1} : combien de temps avant</legend>
          <div className="flex gap-2">
            <input id={`${id}-delay`} type="number" inputMode="numeric" min={1} max={unit === "jours" ? 30 : MAX_REMINDER_HOURS} value={amount} onChange={(event) => setAmount(Number(event.target.value))} aria-label={`Rappel ${index + 1} : nombre`} className={`${inputClassName} w-24`} />
            <select value={unit} onChange={(event) => { const next = event.target.value as "heures" | "jours"; setUnit(next); setAmount(amount, next === "jours" ? 24 : 1); }} aria-label={`Rappel ${index + 1} : unité`} className={inputClassName}>
              <option value="heures">heure(s) avant</option>
              <option value="jours">jour(s) avant</option>
            </select>
          </div>
        </fieldset>
        <label className="min-w-[180px] flex-1">
          <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-animeo-muted"><RecipientIcon aria-hidden="true" className="h-3.5 w-3.5" />À qui</span>
          <select value={rule.recipient} onChange={(event) => onChange({ recipient: event.target.value as ReminderRecipient })} className={inputClassName}>
            {(Object.keys(REMINDER_RECIPIENT_LABELS) as ReminderRecipient[]).map((recipient) => <option key={recipient} value={recipient}>{REMINDER_RECIPIENT_LABELS[recipient]}</option>)}
          </select>
        </label>
        <div className="flex gap-2">
          <IconButton label={showMessage ? `Masquer le mot du rappel ${index + 1}` : `Ajouter un mot au rappel ${index + 1}`} tooltip={showMessage ? "Masquer le mot" : "Ajouter un mot"} active={showMessage} onClick={() => setShowMessage((open) => !open)}>
            <MessageSquareText aria-hidden="true" className="h-5 w-5" />
          </IconButton>
          <IconButton label={`Supprimer le rappel ${index + 1}`} tooltip="Supprimer" variant="danger" onClick={onRemove}>
            <Trash2 aria-hidden="true" className="h-5 w-5" />
          </IconButton>
        </div>
      </div>
      {showMessage ? (
        <label className="mt-3 block">
          <span className="mb-1 block text-xs font-semibold text-animeo-muted">{rule.recipient === "client" ? "Mot ajouté au rappel du client (facultatif)" : "Note pour vous-même (facultatif)"}</span>
          <textarea
            value={rule.message}
            maxLength={MAX_REMINDER_MESSAGE_LENGTH}
            onChange={(event) => onChange({ message: event.target.value })}
            placeholder={rule.recipient === "client" ? "Ex. : pensez à apporter le carnet de santé." : "Ex. : préparer le compte rendu de la séance précédente."}
            className={`${textareaClassName} min-h-20`}
          />
        </label>
      ) : null}
    </div>
  );
}
