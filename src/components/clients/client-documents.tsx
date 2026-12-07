"use client";

import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import { Download, ExternalLink, FileText, Image as ImageIcon, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { ActionMenuButton } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Modal, ModalSection } from "@/components/ui/modal";
import { inputClassName } from "@/components/settings/settings-fields";
import {
  CLIENT_DOCUMENT_ACCEPT,
  CLIENT_DOCUMENT_MAX_BYTES,
  canHandleInvoices,
  clientDocumentKindLabels,
  clientDocumentKinds,
  defaultDocumentName,
  formatFileSize,
  type ClientDocumentKind,
} from "@/lib/client-documents";
import { deleteClientDocumentAction, updateClientDocumentAction } from "@/lib/client-documents-actions";
import { notify } from "@/lib/notify";
import type { Animal, ClientDocument } from "@/data/clients";

/**
 * Documents joints à la fiche d'un client : le compte rendu et la facture
 * de chaque séance, ou tout autre PDF ou image.
 *
 * Deux chemins pour ajouter :
 * - depuis une séance, « + Compte rendu » ou « + Facture » ouvre directement
 *   le choix du fichier — type, animal et séance sont déjà connus ;
 * - depuis la carte « Documents », une fenêtre où l'on précise tout.
 */

export type DocumentLink = { animalId: string | null; consultationId: string | null };

type UploadInput = DocumentLink & { file: File; kind: ClientDocumentKind; name?: string };

/** Le fichier part tel quel vers l'adresse d'API (pas d'action serveur : limite de taille). */
export async function uploadClientDocument(clientId: string, input: UploadInput): Promise<{ ok: true; document: ClientDocument } | { ok: false; error: string }> {
  if (input.file.size > CLIENT_DOCUMENT_MAX_BYTES) return { ok: false, error: "Le fichier dépasse 10 Mo." };
  const form = new FormData();
  form.set("file", input.file);
  form.set("kind", input.kind);
  if (input.name) form.set("name", input.name);
  if (input.animalId) form.set("animalId", input.animalId);
  if (input.consultationId) form.set("consultationId", input.consultationId);
  try {
    const response = await fetch(`/api/clients/${clientId}/documents`, { method: "POST", body: form });
    const body = (await response.json().catch(() => null)) as { ok: boolean; error?: string; document?: ClientDocument } | null;
    if (!response.ok || !body?.ok || !body.document) return { ok: false, error: body?.error ?? "L’envoi a échoué. Réessayez." };
    return { ok: true, document: body.document };
  } catch {
    return { ok: false, error: "L’envoi a échoué. Vérifiez la connexion et réessayez." };
  }
}

/** Télécharge un fichier servi par l'API (en-tête « attachment ») sans quitter la page. */
export function downloadFile(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}

export function documentUrl(document: ClientDocument, download = false): string {
  return `/api/client-documents/${document.id}${download ? "?telecharger" : ""}`;
}

/** Le menu « ⋯ » d'un document : ouvrir, télécharger, modifier, retirer. */
export function DocumentActions({ document, onEdit, onRemove, removeLabel = "Retirer" }: { document: ClientDocument; onEdit?: () => void; onRemove: () => void; removeLabel?: string }) {
  return (
    <ActionMenuButton
      label={`Actions pour ${document.name}`}
      items={[
        { label: "Ouvrir", icon: <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" />, href: documentUrl(document), external: true },
        { label: "Télécharger", icon: <Download aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => downloadFile(documentUrl(document, true)) },
        ...(onEdit ? [{ label: "Modifier", icon: <Pencil aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: onEdit }] : []),
        { label: removeLabel, icon: <Trash2 aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: onRemove, destructive: true },
      ]}
    />
  );
}

export function DocumentIcon({ document, className = "h-4 w-4" }: { document: Pick<ClientDocument, "type">; className?: string }) {
  return document.type === "PDF" ? <FileText aria-hidden="true" className={className} /> : <ImageIcon aria-hidden="true" className={className} />;
}

/**
 * Tout ce qui modifie la liste des documents, à un seul endroit : la fiche
 * garde la liste, chaque bloc (séance, carte Documents) l'affiche.
 */
export type DocumentsController = {
  clientId: string;
  documents: ClientDocument[];
  onAdded: (document: ClientDocument) => void;
  onUpdated: (document: ClientDocument) => void;
  onRemoved: (documentId: string) => void;
};

/** Retirer, après confirmation ; modifier, dans la fenêtre. Partagé par la séance et la carte. */
function useDocumentEditing(controller: DocumentsController) {
  const [editing, setEditing] = useState<ClientDocument | null>(null);
  const [removing, setRemoving] = useState<ClientDocument | null>(null);

  async function remove(document: ClientDocument) {
    setRemoving(null);
    const result = await deleteClientDocumentAction(document.id);
    if (!result.ok) return void notify.error(result.error);
    controller.onRemoved(document.id);
    notify.success(`« ${document.name} » a été retiré de la fiche.`);
  }

  return { editing, setEditing, removing, setRemoving, remove };
}

function DocumentEditingDialogs({ controller, animals, editing, removing, onCloseEdit, onCloseRemove, onRemove }: {
  controller: DocumentsController;
  animals: Animal[];
  editing: ClientDocument | null;
  removing: ClientDocument | null;
  onCloseEdit: () => void;
  onCloseRemove: () => void;
  onRemove: (document: ClientDocument) => void;
}) {
  return (
    <>
      {editing ? (
        <ClientDocumentModal
          controller={controller}
          animals={animals}
          document={editing}
          onClose={onCloseEdit}
        />
      ) : null}
      {removing ? (
        <ConfirmModal
          title="Retirer ce document ?"
          message={`« ${removing.name} » sera supprimé de la fiche. Gardez-en une copie si vous en avez encore besoin.`}
          confirmLabel="Retirer"
          onConfirm={() => onRemove(removing)}
          onClose={onCloseRemove}
        />
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------ séance */

/**
 * Sous une séance : son compte rendu et sa facture. Présents, ils s'ouvrent
 * d'un clic ; absents, un bouton ouvre directement le choix du fichier.
 */
export function SessionDocuments({ controller, animals, animalId, consultationId, sessionLabel, studioReport }: {
  controller: DocumentsController;
  animals: Animal[];
  animalId: string;
  consultationId: string;
  /** « séance du 9 décembre 2025 », pour les messages. */
  sessionLabel: string;
  /** Compte rendu écrit dans le Studio pour le rendez-vous de cette séance. */
  studioReport?: { href: string; status: string } | null;
}) {
  const attached = controller.documents.filter((document) => document.consultationId === consultationId);
  const { editing, setEditing, removing, setRemoving, remove } = useDocumentEditing(controller);
  const hasReport = Boolean(studioReport) || attached.some((document) => document.kind === "COMPTE_RENDU");
  // Sans le droit Finances, pas de facture à joindre (décision du 2026-12-07).
  const hasInvoice = !canHandleInvoices(useCurrentUser()) || attached.some((document) => document.kind === "FACTURE");

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {studioReport ? (
        <a href={studioReport.href} className="inline-flex min-h-11 sm:min-h-9 max-w-full items-center gap-2 rounded-md border border-animeo-border bg-white px-2.5 text-sm text-animeo-dark transition hover:border-animeo-border-strong">
          <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo" />
          <span className="font-medium">Compte rendu</span>
          <span className="text-animeo-muted">· Studio, {studioReport.status.toLocaleLowerCase("fr-FR")}</span>
        </a>
      ) : null}
      {attached.map((document) => (
        <span key={document.id} className="inline-flex min-h-11 sm:min-h-9 max-w-full items-center rounded-md border border-animeo-border bg-white pl-2.5 text-sm text-animeo-dark">
          <a href={documentUrl(document)} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 items-center gap-2 py-1.5 hover:underline" title={document.name}>
            <DocumentIcon document={document} className="h-4 w-4 shrink-0 text-animeo" />
            <span className="shrink-0 font-medium">{clientDocumentKindLabels[document.kind]}</span>
            {/* Le nom, quand il dit autre chose que « Facture — séance du … ». */}
            {document.name.startsWith(clientDocumentKindLabels[document.kind]) ? null : <span className="min-w-0 truncate text-animeo-muted max-sm:hidden">· {document.name}</span>}
            <span className="sr-only"> (s’ouvre dans un nouvel onglet)</span>
          </a>
          <DocumentActions document={document} onEdit={() => setEditing(document)} onRemove={() => setRemoving(document)} />
        </span>
      ))}
      {hasReport ? null : <QuickAttachButton controller={controller} kind="COMPTE_RENDU" link={{ animalId, consultationId }} sessionLabel={sessionLabel} />}
      {hasInvoice ? null : <QuickAttachButton controller={controller} kind="FACTURE" link={{ animalId, consultationId }} sessionLabel={sessionLabel} />}

      <DocumentEditingDialogs
        controller={controller}
        animals={animals}
        editing={editing}
        removing={removing}
        onCloseEdit={() => setEditing(null)}
        onCloseRemove={() => setRemoving(null)}
        onRemove={remove}
      />
    </div>
  );
}

/** « + Facture » : choisir le fichier suffit, il part aussitôt. */
function QuickAttachButton({ controller, kind, link, sessionLabel }: { controller: DocumentsController; kind: ClientDocumentKind; link: DocumentLink; sessionLabel: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  const label = clientDocumentKindLabels[kind];

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setSending(true);
    const result = await uploadClientDocument(controller.clientId, { ...link, file, kind, name: `${label} — ${sessionLabel}` });
    setSending(false);
    if (!result.ok) return void notify.error(result.error);
    controller.onAdded(result.document);
    notify.success(`${label} joint${kind === "FACTURE" ? "e" : ""} à la ${sessionLabel}.`);
  }

  return (
    <>
      <input ref={inputRef} type="file" accept={CLIENT_DOCUMENT_ACCEPT} onChange={handleFile} className="sr-only" tabIndex={-1} aria-hidden="true" />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={sending}
        aria-label={`Joindre ${kind === "FACTURE" ? "la facture" : "le compte rendu"} de la ${sessionLabel}`}
        className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-md border border-dashed border-animeo-border-strong px-2.5 text-sm font-medium text-animeo-muted transition hover:border-animeo hover:text-animeo-dark disabled:opacity-60"
      >
        {sending ? <Upload aria-hidden="true" className="h-4 w-4 animate-pulse" /> : <Plus aria-hidden="true" className="h-4 w-4" />}
        {sending ? "Envoi…" : label}
      </button>
    </>
  );
}

/* ------------------------------------------------------- carte Documents */

/** Tous les documents du client, du plus récent au plus ancien. */
export function ClientDocumentsCard({ controller, animals, consultationLabels, selectedAnimalId }: {
  controller: DocumentsController;
  animals: Animal[];
  /** L'animal affiché sur la fiche : la fenêtre d'ajout le propose d'abord. */
  selectedAnimalId?: string;
  /** Libellé court de chaque séance (« séance du 9 déc. 2025 »), par identifiant. */
  consultationLabels: Map<string, string>;
}) {
  const [adding, setAdding] = useState(false);
  const { editing, setEditing, removing, setRemoving, remove } = useDocumentEditing(controller);
  const animalName = new Map(animals.map((animal) => [animal.id, animal.name]));

  return (
    <section aria-labelledby="client-documents-title" className="rounded-lg border border-animeo-border bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-animeo-border-soft px-4 py-3">
        <h2 id="client-documents-title" className="text-base font-semibold text-animeo-dark">
          Documents{controller.documents.length > 0 ? <span className="ml-1.5 font-normal text-animeo-muted">{controller.documents.length}</span> : null}
        </h2>
        <Button type="button" variant="secondary" size="sm" onClick={() => setAdding(true)} icon={<Plus aria-hidden="true" className="h-4 w-4" />} className="max-sm:min-h-11">
          Ajouter
        </Button>
      </div>
      {controller.documents.length === 0 ? (
        <p className="px-4 py-5 text-sm text-animeo-muted">
          Comptes rendus, factures, radios… Joignez-les ici ou directement sous une séance.
        </p>
      ) : (
        <ul className="divide-y divide-animeo-border-soft">
          {controller.documents.map((document) => {
            const context = [
              document.animalId ? animalName.get(document.animalId) : document.formerAnimalName ? `${document.formerAnimalName} (supprimé)` : "Fiche client",
              document.consultationId ? consultationLabels.get(document.consultationId) : null,
            ].filter(Boolean).join(" · ");
            return (
              <li key={document.id} className="flex items-center gap-3 py-2 pl-4 pr-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-animeo-bg text-animeo">
                  <DocumentIcon document={document} />
                </span>
                <a href={documentUrl(document)} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 py-1 hover:[&>span:first-child]:underline">
                  <span className="block truncate text-sm font-medium text-animeo-dark" title={document.name}>{document.name}</span>
                  <span className="block truncate text-xs text-animeo-muted">{clientDocumentKindLabels[document.kind]} · {context} · {document.addedOn}</span>
                  <span className="sr-only"> (s’ouvre dans un nouvel onglet)</span>
                </a>
                <DocumentActions document={document} onEdit={() => setEditing(document)} onRemove={() => setRemoving(document)} />
              </li>
            );
          })}
        </ul>
      )}

      {adding ? <ClientDocumentModal controller={controller} animals={animals} initial={{ animalId: selectedAnimalId ?? null }} onClose={() => setAdding(false)} /> : null}
      <DocumentEditingDialogs
        controller={controller}
        animals={animals}
        editing={editing}
        removing={removing}
        onCloseEdit={() => setEditing(null)}
        onCloseRemove={() => setRemoving(null)}
        onRemove={remove}
      />
    </section>
  );
}

/* ------------------------------------------------------------- fenêtre */

/**
 * Ajouter un document (fichier, type, animal, séance, nom), ou modifier
 * celui qui est passé (tout sauf le fichier).
 */
export function ClientDocumentModal({ controller, animals, document, initial, onClose }: {
  controller: DocumentsController;
  animals: Animal[];
  /** Présent : modification. */
  document?: ClientDocument;
  initial?: Partial<DocumentLink & { kind: ClientDocumentKind }>;
  onClose: () => void;
}) {
  const editing = Boolean(document);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [kind, setKind] = useState<ClientDocumentKind>(document?.kind ?? initial?.kind ?? "COMPTE_RENDU");
  const kindOptions = canHandleInvoices(useCurrentUser()) ? clientDocumentKinds : clientDocumentKinds.filter((option) => option !== "FACTURE");
  const [animalId, setAnimalId] = useState<string>(document ? document.animalId ?? "" : initial?.animalId ?? (animals.length === 1 ? animals[0].id : ""));
  const [consultationId, setConsultationId] = useState<string>(document?.consultationId ?? initial?.consultationId ?? "");
  const [name, setName] = useState(document?.name ?? "");
  const [nameTouched, setNameTouched] = useState(editing);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const animal = animals.find((candidate) => candidate.id === animalId) ?? null;
  const sessions = animal?.consultations ?? [];

  function chooseFile(next: File | undefined) {
    if (!next) return;
    if (next.size > CLIENT_DOCUMENT_MAX_BYTES) {
      setFile(null);
      setFileError(`Ce fichier pèse ${formatFileSize(next.size)} : la limite est de 10 Mo.`);
      return;
    }
    if (!/^(application\/pdf|image\/(jpeg|png|webp))$/.test(next.type)) {
      setFile(null);
      setFileError("Choisissez un PDF ou une image (JPG, PNG, WebP).");
      return;
    }
    setFile(next);
    setFileError(null);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files?.[0]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing && !file) {
      setFileError("Choisissez le fichier à joindre.");
      return;
    }
    if (editing && !shownName.trim()) return void notify.error("Donnez un nom au document.");
    setSaving(true);
    const link = { animalId: animalId || null, consultationId: consultationId || null };
    if (document) {
      const result = await updateClientDocumentAction(document.id, { name: shownName, kind, ...link });
      setSaving(false);
      if (!result.ok) return void notify.error(result.error);
      controller.onUpdated(result.document);
      notify.success("Document mis à jour.");
    } else if (file) {
      const result = await uploadClientDocument(controller.clientId, { file, kind, name: shownName.trim() || undefined, ...link });
      setSaving(false);
      if (!result.ok) return void notify.error(result.error);
      controller.onAdded(result.document);
      notify.success(`« ${result.document.name} » a été joint à la fiche.`);
    }
    onClose();
  }

  const session = sessions.find((candidate) => candidate.id === consultationId);
  // Tant que le nom n'a pas été écrit à la main, il suit les choix :
  // « Facture — séance du 9 décembre 2025 », sinon le nom du fichier.
  const suggestedName = session ? `${clientDocumentKindLabels[kind]} — séance du ${session.date}` : file ? defaultDocumentName(file.name) : "";
  const shownName = nameTouched ? name : suggestedName;
  const summary = [clientDocumentKindLabels[kind], animal ? animal.name : "Fiche client", session ? `séance du ${session.date}` : null].filter(Boolean).join(" · ");

  return (
    <Modal
      title={editing ? "Modifier le document" : "Ajouter un document"}
      size="md"
      onClose={onClose}
      onSubmit={submit}
      summary={summary}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} data-cancel>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? (editing ? "Enregistrement…" : "Envoi…") : editing ? "Enregistrer" : "Ajouter le document"}</Button>
        </>
      }
    >
      {editing ? null : (
        <ModalSection title="Fichier">
          <div
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition ${dragging ? "border-animeo bg-animeo-soft" : "border-animeo-border-strong"}`}
          >
            <input ref={inputRef} id="client-document-file" type="file" accept={CLIENT_DOCUMENT_ACCEPT} onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = ""; }} className="sr-only" aria-describedby="client-document-file-hint" />
            {file ? (
              <p className="flex max-w-full items-center gap-2 text-sm text-animeo-dark">
                <DocumentIcon document={{ type: file.type === "application/pdf" ? "PDF" : "Image" }} className="h-5 w-5 shrink-0 text-animeo" />
                <span className="min-w-0 truncate font-medium">{file.name}</span>
                <span className="shrink-0 text-animeo-muted">{formatFileSize(file.size)}</span>
              </p>
            ) : (
              <Upload aria-hidden="true" className="h-6 w-6 text-animeo-muted" />
            )}
            <Button type="button" variant="secondary" size="sm" onClick={() => inputRef.current?.click()} className="max-sm:min-h-11">
              {file ? "Choisir un autre fichier" : "Choisir un fichier"}
            </Button>
            <p id="client-document-file-hint" className="text-xs text-animeo-muted">PDF ou image (JPG, PNG, WebP), 10 Mo au plus. Vous pouvez aussi le glisser ici.</p>
          </div>
          {fileError ? <p role="alert" className="mt-2 text-sm font-medium text-animeo-danger">{fileError}</p> : null}
        </ModalSection>
      )}

      <ModalSection title="Type">
        <div role="radiogroup" aria-label="Type de document" className={`grid gap-2 ${kindOptions.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {kindOptions.map((option) => (
            <label key={option} className={`relative flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-2 text-center text-sm font-medium transition ${kind === option ? "border-animeo bg-animeo-soft text-animeo-dark" : "border-animeo-border text-animeo-muted hover:border-animeo-border-strong"}`}>
              <input type="radio" name="client-document-kind" value={option} checked={kind === option} onChange={() => setKind(option)} className="absolute inset-0 cursor-pointer opacity-0" />
              {option === "AUTRE" ? "Autre" : clientDocumentKindLabels[option]}
            </label>
          ))}
        </div>
      </ModalSection>

      <ModalSection title="Concerne">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-animeo-dark">
            Animal
            <select value={animalId} onChange={(event) => { setAnimalId(event.target.value); setConsultationId(""); }} className={`${inputClassName} mt-1.5`}>
              <option value="">Aucun (fiche du client)</option>
              {animals.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-animeo-dark">
            Séance
            <select value={consultationId} onChange={(event) => setConsultationId(event.target.value)} disabled={!animal || sessions.length === 0} className={`${inputClassName} mt-1.5 disabled:opacity-60`}>
              <option value="">{!animal ? "Choisissez d’abord l’animal" : sessions.length === 0 ? "Aucune séance" : "Aucune en particulier"}</option>
              {sessions.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.date} · {candidate.service}</option>)}
            </select>
          </label>
        </div>
      </ModalSection>

      <ModalSection title="Nom">
        <label htmlFor="client-document-name" className="sr-only">Nom du document</label>
        <input
          id="client-document-name"
          value={shownName}
          onChange={(event) => { setName(event.target.value); setNameTouched(true); }}
          maxLength={120}
          placeholder={file ? defaultDocumentName(file.name) : "Ex. Facture de novembre"}
          className={inputClassName}
        />
      </ModalSection>
    </Modal>
  );
}
