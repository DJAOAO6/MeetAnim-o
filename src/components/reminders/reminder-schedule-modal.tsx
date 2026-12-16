"use client";

import { useState, type FormEvent } from "react";
import type { Reminder, ReminderClientOption } from "@/data/reminders";
import { Modal } from "@/components/ui/modal";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-time-input";

export type ReminderFormValue = {
  id?: string;
  clientId: string;
  animalId: string;
  dueDate: string;
  delay: Reminder["delay"];
  note: string;
};

type ReminderScheduleModalProps = {
  reminder?: Reminder;
  clients: ReminderClientOption[];
  saving: boolean;
  onClose: () => void;
  onSave: (value: ReminderFormValue) => void;
};

const inputClassName = "h-11 w-full rounded-md border border-animeo-border-strong bg-animeo-surface px-3.5 text-sm text-animeo-dark outline-none transition focus:border-animeo";

function defaultDueDateId(): string {
  const inSixMonths = new Date();
  inSixMonths.setMonth(inSixMonths.getMonth() + 6);
  return inSixMonths.toISOString().slice(0, 10);
}

function todayLabel(): string {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date());
}

export function ReminderScheduleModal({ reminder, clients, saving, onClose, onSave }: ReminderScheduleModalProps) {
  const initialClientId = reminder?.clientId ?? clients[0]?.id ?? "";
  const initialClient = clients.find((client) => client.id === initialClientId) ?? clients[0];
  const [clientId, setClientId] = useState(initialClientId);
  const [animalId, setAnimalId] = useState(reminder?.animalId ?? initialClient?.animals[0]?.id ?? "");
  const [dueDate, setDueDate] = useState(reminder?.dueDate ?? defaultDueDateId());
  const [delay, setDelay] = useState<Reminder["delay"]>(reminder?.delay ?? "6 mois");
  const [note, setNote] = useState(reminder?.note ?? "");
  const selectedClient = clients.find((client) => client.id === clientId) ?? clients[0];

  function handleClientChange(nextClientId: string) {
    const nextClient = clients.find((client) => client.id === nextClientId);
    setClientId(nextClientId);
    setAnimalId(nextClient?.animals[0]?.id ?? "");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave({ id: reminder?.id, clientId, animalId, dueDate, delay, note: note.trim() });
  }

  const clientName = selectedClient?.name ?? "";
  const animalName = selectedClient?.animals.find((animal) => animal.id === animalId)?.name ?? "";

  return (
    <Modal
      title={reminder ? "Modifier le rappel" : "Programmer un rappel"}
      description="Le rappel sera enregistré dans le suivi client."
      onClose={onClose}
      onSubmit={handleSubmit}
      size="md"
      summary={animalName ? (
        <p className="truncate text-sm text-animeo-muted">
          <span className="font-semibold text-animeo-dark">{animalName}</span> · {clientName} · le {formatDueDate(dueDate)}
        </p>
      ) : null}
      footer={
        <>
          <Button type="button" variant="secondary" data-cancel onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving} icon={<Check aria-hidden="true" className="h-4 w-4" />}>
            {saving ? "Enregistrement…" : reminder ? "Enregistrer les modifications" : "Programmer le rappel"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client">
          <select value={clientId} onChange={(event) => handleClientChange(event.target.value)} className={inputClassName} required>
            {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
          </select>
        </Field>

        <Field label="Animal">
          <select value={animalId} onChange={(event) => setAnimalId(event.target.value)} className={inputClassName} required>
            {selectedClient?.animals.map((animal) => <option key={animal.id} value={animal.id}>{animal.name} · {animal.species}</option>)}
          </select>
        </Field>

        <Field label="Délai prévu">
          <select value={delay} onChange={(event) => setDelay(event.target.value as Reminder["delay"])} className={inputClassName} required>
            <option value="3 mois">3 mois</option>
            <option value="6 mois">6 mois</option>
            <option value="12 mois">12 mois</option>
            <option value="Date personnalisée">Date personnalisée</option>
          </select>
        </Field>

        <div>
          <Field label="Date du rappel">
            <DateInput value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={inputClassName} required />
          </Field>
          <p className="mt-1.5 text-xs text-animeo-muted">Après le {todayLabel()}, il est classé « À venir », pas « À relancer ».</p>
        </div>

        <label className="block sm:col-span-2">
          <span className="mb-2 block text-sm font-bold text-animeo-dark">Note facultative</span>
          <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} placeholder="Ex. suivi de mobilité à prévoir…" className="w-full resize-y rounded-md border border-animeo-border-strong bg-animeo-surface p-3.5 text-sm text-animeo-dark outline-none transition placeholder:text-animeo-subtle focus:border-animeo" />
        </label>
      </div>
    </Modal>
  );
}

function formatDueDate(dateId: string): string {
  if (!dateId) return "—";
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${dateId}T12:00:00`));
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-bold text-animeo-dark">{label}</span>
      {children}
    </label>
  );
}
