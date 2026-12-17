"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { SimilarClientsNotice, useSimilarClients } from "@/components/clients/similar-clients-notice";
import { Field, inputClassName } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useUnsavedChangesWarning } from "@/components/ui/unsaved-changes-warning";
import type { Client } from "@/data/clients";
import type { ClientContactInput } from "@/lib/clients-actions";

type ClientEditModalProps = {
  client?: Client;
  onClose: () => void;
  /** Renvoie le refus du serveur pour un e-mail déjà pris, pour proposer « Enregistrer quand même ». */
  onSave: (input: ClientContactInput, allowDuplicate: boolean) => Promise<{ duplicateError: string } | void>;
  saving: boolean;
};

export function ClientEditModal({ client, onClose, onSave, saving }: ClientEditModalProps) {
  const [draft, setDraft] = useState<ClientContactInput>({
    firstName: client?.firstName ?? "",
    lastName: client?.lastName ?? "",
    phone: client?.phone ?? "",
    email: client?.email ?? "",
    city: client?.city ?? "",
    postalCode: client?.postalCode ?? "",
    address: client?.address ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [duplicateBlocked, setDuplicateBlocked] = useState(false);
  const similar = useSimilarClients(draft, client?.id);
  const [initialSnapshot] = useState(() => JSON.stringify(draft));
  const isDirty = JSON.stringify(draft) !== initialSnapshot;
  const { guard } = useUnsavedChangesWarning(isDirty);
  function guardedClose() {
    guard(onClose);
  }

  function update<K extends keyof ClientContactInput>(key: K, value: ClientContactInput[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await save(false);
  }

  async function save(allowDuplicate: boolean) {
    setError(null);
    setDuplicateBlocked(false);
    if (!draft.firstName.trim() || !draft.lastName.trim()) {
      setError("Le prénom et le nom sont obligatoires.");
      return;
    }
    const refused = await onSave(draft, allowDuplicate);
    if (refused) {
      setError(refused.duplicateError);
      setDuplicateBlocked(true);
    }
  }

  // onSubmit : la fenêtre rend elle-même le <form> autour du contenu et de
  // la barre d'actions, où vit le bouton d'envoi — dans le portail.
  return (
    <Modal
      onSubmit={submit}
      title={client ? `Modifier ${client.firstName} ${client.lastName}` : "Nouveau client"}
      description="Fiche client"
      onClose={guardedClose}
      footer={
        <>
          <Button type="button" variant="secondary" data-cancel onClick={guardedClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Enregistrement…" : client ? "Enregistrer les modifications" : "Créer le client"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
          {error ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-animeo-danger-soft px-4 py-3 text-sm font-bold text-animeo-danger">
              <span>{error}</span>
              {duplicateBlocked ? <Button type="button" variant="secondary" size="sm" disabled={saving} onClick={() => void save(true)}>Enregistrer quand même</Button> : null}
            </div>
          ) : null}

          <ClientContactFields draft={draft} onChange={update} />
          <SimilarClientsNotice
            matches={similar}
            actionsFor={(match) => (
              <Link href={`/dashboard/clients/${match.id}`} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-xs font-semibold text-animeo-dark hover:bg-animeo-soft">
                Voir la fiche
              </Link>
            )}
          />
      </div>
    </Modal>
  );
}

/** Les coordonnées d'un propriétaire : fiche client, et nouveau client avec ses animaux. */
export function ClientContactFields({ draft, onChange }: {
  draft: ClientContactInput;
  onChange: <K extends keyof ClientContactInput>(key: K, value: ClientContactInput[K]) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Prénom"><input value={draft.firstName} onChange={(event) => onChange("firstName", event.target.value)} className={inputClassName} required /></Field>
      <Field label="Nom"><input value={draft.lastName} onChange={(event) => onChange("lastName", event.target.value)} className={inputClassName} required /></Field>
      <Field label="Téléphone"><input value={draft.phone} onChange={(event) => onChange("phone", event.target.value)} className={inputClassName} placeholder="06 12 34 56 78" /></Field>
      <Field label="Email"><input type="email" value={draft.email} onChange={(event) => onChange("email", event.target.value)} className={inputClassName} placeholder="vous@exemple.fr" /></Field>
      <div className="sm:col-span-2"><Field label="Adresse"><input value={draft.address} onChange={(event) => onChange("address", event.target.value)} className={inputClassName} /></Field></div>
      <Field label="Code postal"><input value={draft.postalCode} onChange={(event) => onChange("postalCode", event.target.value)} className={inputClassName} inputMode="numeric" /></Field>
      <Field label="Ville"><input value={draft.city} onChange={(event) => onChange("city", event.target.value)} className={inputClassName} /></Field>
    </div>
  );
}
