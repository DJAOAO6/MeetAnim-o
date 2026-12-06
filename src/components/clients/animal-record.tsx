"use client";

import { sexLabel } from "@/lib/animal-validation";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ChangeEvent, type ReactNode } from "react";
import { Building2, Camera, FileText, House, Pencil, Plus, Trash2 } from "lucide-react";
import { AnimalEditModal } from "@/components/clients/animal-edit-modal";
import { SessionDocuments, type DocumentsController } from "@/components/clients/client-documents";
import { ActionMenuButton, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { createDocumentAction, getDocumentsForAnimal, getDocumentTemplates } from "@/lib/documents-actions";
import { deleteAnimalAction } from "@/lib/clients-actions";
import { pickDefaultTemplate } from "@/lib/documents/templates";
import { notify } from "@/lib/notify";
import type { Animal, Consultation } from "@/data/clients";
import type { StudioDocumentSummary } from "@/data/documents";
import { fileToCompressedDataUrl } from "@/lib/images/compress-image";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { hasModule } from "@/lib/modules";
import { SpeciesAvatar } from "@/components/ui/species-avatar";

type AnimalRecordProps = {
  animal: Animal;
  /** Tous les animaux du client : la fenêtre des documents propose de choisir. */
  animals: Animal[];
  clientId: string;
  photo?: string;
  canDelete: boolean;
  documents: DocumentsController;
  onPhotoChange: (photo: string | null) => void;
  onAnimalUpdated: (animal: Animal) => void;
  onAnimalDeleted: (animalId: string) => void;
};

/**
 * La fiche d'un animal, dans l'ordre où on la lit avant une séance :
 * qui il est, sa santé, puis ses séances — chacune avec son compte rendu et
 * sa facture.
 */
export function AnimalRecord({ animal, animals, clientId, photo, canDelete, documents, onPhotoChange, onAnimalUpdated, onAnimalDeleted }: AnimalRecordProps) {
  // Comptes rendus du Studio : un module (src/lib/modules.ts).
  const showStudio = hasModule(useCurrentUser()?.modules, "DOCUMENTS");
  const studio = useStudioDocuments(animal.id, showStudio);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, startDeleting] = useTransition();

  async function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 5_000_000) return void notify.error("La photo doit peser moins de 5 Mo.");
    try {
      onPhotoChange(await fileToCompressedDataUrl(file, { maxDimension: 640, maxBytes: 300_000 }));
    } catch {
      notify.error("Cette image n’a pas pu être utilisée. Essayez un fichier JPG, PNG ou WebP.");
    }
  }

  function deleteAnimal() {
    setConfirmingDelete(false);
    startDeleting(async () => {
      const result = await deleteAnimalAction(animal.id);
      if (!result.ok) return void notify.error(result.error);
      notify.success(`La fiche de ${animal.name} a été supprimée.`);
      onAnimalDeleted(animal.id);
    });
  }

  const menu: ActionMenuItem[] = [
    { label: photo ? "Remplacer la photo" : "Ajouter une photo", icon: <Camera aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => photoInputRef.current?.click() },
    ...(photo ? [{ label: "Retirer la photo", onSelect: () => onPhotoChange(null) }] : []),
    ...(canDelete ? [{ label: `Supprimer ${animal.name}`, icon: <Trash2 aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setConfirmingDelete(true), destructive: true }] : []),
  ];

  const facts = [animal.age, animal.weight, sexLabel(animal.species, animal.sex)].filter((value) => value && value !== "-" && value.trim() !== "");
  const reportsBySession = new Map(studio.documents?.filter((document) => document.appointmentId).map((document) => [document.appointmentId!, document]) ?? []);
  const sessionAppointments = new Set(animal.consultations.map((consultation) => consultation.appointmentId).filter(Boolean));
  const looseReports = studio.documents?.filter((document) => !document.appointmentId || !sessionAppointments.has(document.appointmentId)) ?? null;

  return (
    <div className={`space-y-6 ${deleting ? "opacity-60" : ""}`}>
      <section aria-labelledby="animal-title" className="rounded-lg border border-animeo-border bg-white">
        <div className="flex items-start gap-4 p-4 sm:p-5">
          <button type="button" onClick={() => photoInputRef.current?.click()} aria-label={photo ? `Remplacer la photo de ${animal.name}` : `Ajouter une photo de ${animal.name}`} className="group relative shrink-0 rounded-full">
            <SpeciesAvatar species={animal.species} name={animal.name} photo={photo} size={72} />
            <span className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-animeo-border bg-white text-animeo-muted transition group-hover:text-animeo-dark">
              <Camera aria-hidden="true" className="h-3.5 w-3.5" />
            </span>
          </button>
          <input ref={photoInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhoto} className="sr-only" tabIndex={-1} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 id="animal-title" className="text-xl font-semibold text-animeo-dark">{animal.name}</h2>
            <p className="mt-0.5 text-sm text-animeo-muted">{[animal.species, animal.breed].filter(Boolean).join(" · ")}</p>
            {facts.length > 0 ? (
              <p className="mt-1 flex flex-wrap gap-x-1.5 text-sm text-animeo-dark">
                {facts.map((fact, index) => (
                  <span key={fact} className="inline-flex gap-x-1.5">
                    {index > 0 ? <span aria-hidden="true" className="text-animeo-subtle">·</span> : null}
                    <span>{fact}</span>
                  </span>
                ))}
              </p>
            ) : null}
            {animal.place ? <p className="mt-1 text-sm text-animeo-muted">Vit au {animal.place.name}, {animal.place.city}</p> : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button type="button" variant="secondary" onClick={() => setEditing(true)} aria-label={`Modifier la fiche de ${animal.name}`} icon={<Pencil aria-hidden="true" className="h-4 w-4" />}>
              <span className="max-sm:sr-only">Modifier</span>
            </Button>
            <ActionMenuButton label={`Plus d’actions pour ${animal.name}`} items={menu} />
          </div>
        </div>

        <dl className="grid border-t border-animeo-border-soft sm:grid-cols-2">
          <HealthField label="Antécédents" value={animal.history} />
          <HealthField label="Pathologies, sensibilités" value={animal.conditions} />
          <HealthField label="Traitements" value={animal.treatments} />
          <HealthField label="Notes" value={animal.notes} highlight />
        </dl>
      </section>

      <section aria-labelledby="sessions-title" className="rounded-lg border border-animeo-border bg-white">
        <div className="border-b border-animeo-border-soft px-4 py-3 sm:px-5">
          <h2 id="sessions-title" className="text-base font-semibold text-animeo-dark">
            Séances{animal.consultations.length > 0 ? <span className="ml-1.5 font-normal text-animeo-muted">{animal.consultations.length}</span> : null}
          </h2>
          <p className="mt-0.5 text-sm text-animeo-muted">Joignez à chacune son compte rendu et sa facture.</p>
        </div>
        {animal.consultations.length === 0 ? (
          <p className="px-4 py-5 text-sm text-animeo-muted sm:px-5">
            Aucune séance pour {animal.name}. Elles s’ajoutent ici quand un rendez-vous est marqué comme réalisé.
          </p>
        ) : (
          <ol className="divide-y divide-animeo-border-soft">
            {animal.consultations.map((consultation) => {
              const report = consultation.appointmentId ? reportsBySession.get(consultation.appointmentId) : undefined;
              return (
                <SessionItem key={consultation.id} consultation={consultation}>
                  <SessionDocuments
                    controller={documents}
                    animals={animals}
                    animalId={animal.id}
                    consultationId={consultation.id}
                    sessionLabel={`séance du ${consultation.date}`}
                    studioReport={report ? { href: `/dashboard/documents/${report.id}`, status: report.status } : null}
                  />
                </SessionItem>
              );
            })}
          </ol>
        )}
      </section>

      {showStudio ? <StudioReports animal={animal} clientId={clientId} documents={looseReports} filedUnderSessions={(studio.documents?.length ?? 0) - (looseReports?.length ?? 0)} /> : null}

      {editing ? (
        <AnimalEditModal
          animal={animal}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            onAnimalUpdated(updated);
            setEditing(false);
          }}
        />
      ) : null}
      {confirmingDelete ? (
        <ConfirmModal
          title={`Supprimer ${animal.name} ?`}
          message={`Supprimer définitivement la fiche de ${animal.name} et son historique de séances ? Ses comptes rendus et ses documents restent sur la fiche du client. Cette action est irréversible.`}
          confirmLabel="Supprimer"
          onConfirm={deleteAnimal}
          onClose={() => setConfirmingDelete(false)}
        />
      ) : null}
    </div>
  );
}

function HealthField({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  const filled = value.trim() !== "";
  return (
    <div className={`border-animeo-border-soft px-4 py-3 sm:px-5 max-sm:border-t max-sm:first:border-t-0 sm:[&:nth-child(n+3)]:border-t sm:odd:border-r ${highlight && filled ? "bg-animeo-warning-soft/60" : ""}`}>
      <dt className={`text-xs font-medium ${highlight && filled ? "text-animeo-warning" : "text-animeo-muted"}`}>{label}</dt>
      <dd className={`mt-1 whitespace-pre-line text-sm ${filled ? "text-animeo-dark" : "text-animeo-subtle"}`}>{filled ? value : "Rien de noté"}</dd>
    </div>
  );
}

const modeLook: Record<Consultation["mode"], { icon: ReactNode; dot: string }> = {
  Cabinet: { icon: <Building2 aria-hidden="true" className="h-3.5 w-3.5" />, dot: "bg-animeo" },
  Domicile: { icon: <House aria-hidden="true" className="h-3.5 w-3.5" />, dot: "bg-animeo-home" },
};

function SessionItem({ consultation, children }: { consultation: Consultation; children: ReactNode }) {
  const look = modeLook[consultation.mode];
  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-sm font-semibold text-animeo-dark">{consultation.date}</h3>
        <p className="text-sm tabular-nums text-animeo-dark">{consultation.price}</p>
      </div>
      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-animeo-muted">
        <span>{consultation.service}</span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5">
          {look.icon}
          <span className={`h-1.5 w-1.5 rounded-full ${look.dot}`} aria-hidden="true" />
          {consultation.mode}
        </span>
        {consultation.status === "Annulé" ? <span className="rounded bg-animeo-bg px-1.5 py-0.5 text-xs font-medium text-animeo-muted">Annulée</span> : null}
      </p>
      {consultation.summary ? <p className="mt-2 whitespace-pre-line text-sm text-animeo-dark">{consultation.summary}</p> : null}
      {children}
    </li>
  );
}

/**
 * Comptes rendus du Studio de cet animal. Chargés après le montage : changer
 * d'animal est un simple état de la fiche, pas une navigation, et les
 * charger pour tous les animaux alourdirait toutes les autres lectures de
 * `Animal`.
 */
function useStudioDocuments(animalId: string, enabled: boolean) {
  // Le résultat est rangé avec l'animal pour lequel il a été chargé : le
  // « chargement » se déduit à la lecture, sans remise à zéro dans l'effet.
  const [loaded, setLoaded] = useState<{ animalId: string; documents: StudioDocumentSummary[] } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    getDocumentsForAnimal(animalId).then((result) => {
      if (!cancelled) setLoaded({ animalId, documents: result });
    });
    return () => {
      cancelled = true;
    };
  }, [animalId, enabled]);
  return { documents: loaded?.animalId === animalId ? loaded.documents : null };
}

/** Les comptes rendus du Studio qui ne sont rangés sous aucune séance, et le bouton pour en écrire un. */
function StudioReports({ animal, clientId, documents, filedUnderSessions }: {
  animal: Animal;
  clientId: string;
  documents: StudioDocumentSummary[] | null;
  /** Ceux qui sont déjà rangés sous leur séance, plus haut. */
  filedUnderSessions: number;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  async function handleCreate() {
    setCreating(true);
    const templates = await getDocumentTemplates();
    const template = pickDefaultTemplate(animal.species, templates);
    const result = await createDocumentAction({ title: `Compte rendu — ${animal.name}`, clientId, animalId: animal.id, templateId: template?.id });
    setCreating(false);
    if (!result.ok) return void notify.error(result.error);
    router.push(`/dashboard/documents/${result.id}`);
  }

  return (
    <section aria-labelledby="studio-title" className="rounded-lg border border-animeo-border bg-white">
      <div className="flex flex-col gap-3 border-b border-animeo-border-soft px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0">
          <h2 id="studio-title" className="text-base font-semibold text-animeo-dark">Comptes rendus du Studio</h2>
          <p className="mt-0.5 text-sm text-animeo-muted">Écrits dans le logiciel, à partir d’un modèle.</p>
        </div>
        <Button type="button" variant="secondary" onClick={handleCreate} disabled={creating} icon={<Plus aria-hidden="true" className="h-4 w-4" />} className="shrink-0">
          {creating ? "Création…" : "Nouveau compte rendu"}
        </Button>
      </div>
      {documents === null ? (
        <p className="px-4 py-4 text-sm text-animeo-muted sm:px-5">Chargement…</p>
      ) : documents.length === 0 ? (
        <p className="px-4 py-4 text-sm text-animeo-muted sm:px-5">
          {filedUnderSessions > 0 ? `Les comptes rendus de ${animal.name} sont rangés sous leur séance.` : `Aucun compte rendu écrit dans le Studio pour ${animal.name}.`}
        </p>
      ) : (
        <ul className="divide-y divide-animeo-border-soft">
          {documents.map((document) => (
            <li key={document.id}>
              <Link href={`/dashboard/documents/${document.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-animeo-bg sm:px-5">
                <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-animeo-dark">{document.title}</span>
                  <span className="block text-xs text-animeo-muted">Modifié le {document.updatedAt}</span>
                </span>
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${document.status === "Finalisé" ? "bg-animeo-positive-soft text-animeo-hover" : "bg-animeo-warning-soft text-animeo-warning"}`}>
                  {document.status}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
