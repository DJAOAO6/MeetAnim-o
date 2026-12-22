"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, FolderArchive } from "lucide-react";
import { DocumentActions, DocumentIcon, documentUrl } from "@/components/clients/client-documents";
import { HandheldBackBar } from "@/components/layout/handheld-back-bar";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { clientDocumentKindLabels } from "@/lib/client-documents";
import { deleteClientDocumentAction } from "@/lib/client-documents-actions";
import { notify } from "@/lib/notify";
import type { ClientDocument } from "@/data/clients";

/**
 * Supprimer un client garde ses documents joints (décision de Loïc,
 * 2026-12-06 : une facture se garde 10 ans). Ils se retrouvent ici, sous le
 * nom de l'ancien client, et ne se suppriment que d'ici, un par un.
 */
export function KeptDocuments({ documents: initial }: { documents: ClientDocument[] }) {
  const [documents, setDocuments] = useState(initial);
  const [removing, setRemoving] = useState<ClientDocument | null>(null);

  async function remove(document: ClientDocument) {
    setRemoving(null);
    const result = await deleteClientDocumentAction(document.id);
    if (!result.ok) return void notify.error(result.error);
    setDocuments((current) => current.filter((item) => item.id !== document.id));
    notify.success(`« ${document.name} » a été supprimé.`);
  }

  return (
    <>
      <HandheldBackBar title="Documents conservés" href="/dashboard/clients" backLabel="Retour aux clients" />
      <div className="contents handheld:[&_h1]:hidden handheld:[&>a]:hidden handheld:[&>header]:mb-3">
      <Link href="/dashboard/clients" className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-animeo-muted transition hover:text-animeo-dark sm:min-h-0">
        <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        Clients
      </Link>
      <PageHeader title="Documents conservés" description="Comptes rendus et factures des clients supprimés. Une facture se garde 10 ans." />
      </div>

      <section aria-label="Documents conservés" className="overflow-hidden rounded-lg border border-animeo-border bg-white">
        {documents.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <FolderArchive aria-hidden="true" className="mx-auto h-8 w-8 text-animeo-subtle" />
            <p className="mt-3 font-semibold text-animeo-dark">Aucun document conservé</p>
            <p className="mt-1 text-sm text-animeo-muted">Les documents d’un client supprimé arrivent ici.</p>
          </div>
        ) : (
          <ul className="divide-y divide-animeo-border-soft">
            {documents.map((document) => (
              <li key={document.id} className="flex items-center gap-3 py-2 pl-4 pr-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-animeo-bg text-animeo">
                  <DocumentIcon document={document} />
                </span>
                <a href={documentUrl(document)} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 py-1 hover:[&>span:first-child]:underline">
                  <span className="block truncate text-sm font-medium text-animeo-dark" title={document.name}>{document.name}</span>
                  <span className="block truncate text-xs text-animeo-muted">
                    {[clientDocumentKindLabels[document.kind], document.formerClientName ?? "Client supprimé", document.formerAnimalName, `ajouté le ${document.addedOn}`].filter(Boolean).join(" · ")}
                  </span>
                  <span className="sr-only"> (s’ouvre dans un nouvel onglet)</span>
                </a>
                <DocumentActions document={document} onRemove={() => setRemoving(document)} removeLabel="Supprimer" />
              </li>
            ))}
          </ul>
        )}
      </section>

      {removing ? (
        <ConfirmModal
          title="Supprimer ce document ?"
          message={`« ${removing.name} » sera supprimé définitivement. Une facture se garde 10 ans : vérifiez que vous en avez une copie.`}
          confirmLabel="Supprimer"
          onConfirm={() => remove(removing)}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </>
  );
}
