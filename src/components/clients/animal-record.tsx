"use client";

import { sexLabel } from "@/lib/animal-validation";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ChangeEvent, type ReactNode } from "react";
import { Building2, Camera, FileText, House, MapPinned, Pencil, Plus, Trash2 } from "lucide-react";
import { AnimalEditModal } from "@/components/clients/animal-edit-modal";
import { SessionDocuments, type DocumentsController } from "@/components/clients/client-documents";
import { useMapLink } from "@/components/clients/use-map-link";
import { ActionMenuButton, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { deleteAnimalAction } from "@/lib/clients-actions";
import { notify } from "@/lib/notify";
import type { Animal, Consultation } from "@/data/clients";
import { fileToCompressedDataUrl } from "@/lib/images/compress-image";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { hasModule } from "@/lib/modules";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import { deNom } from "@/lib/format";

type AnimalRecordProps = {
  animal: Animal;
  /** Tous les animaux du client : la fenêtre des documents propose de choisir. */
  animals: Animal[];
  clientId: string;
  /** Sa position sur la carte des clients : son lieu, sinon celle du client. */
  mapHref?: string | null;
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
export function AnimalRecord({ animal, animals, clientId, mapHref: knownMapHref, photo, canDelete, documents, onPhotoChange, onAnimalUpdated, onAnimalDeleted }: AnimalRecordProps) {
  const mapHref = useMapLink(knownMapHref);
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
      notify.success(`La fiche ${deNom(animal.name)} a été supprimée.`);
      onAnimalDeleted(animal.id);
    });
  }

  const menu: ActionMenuItem[] = [
    { label: photo ? "Remplacer la photo" : "Ajouter une photo", icon: <Camera aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => photoInputRef.current?.click() },
    ...(photo ? [{ label: "Retirer la photo", onSelect: () => onPhotoChange(null) }] : []),
    ...(canDelete ? [{ label: `Supprimer ${animal.name}`, icon: <Trash2 aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setConfirmingDelete(true), destructive: true }] : []),
  ];

  const facts = [animal.age, animal.weight, sexLabel(animal.species, animal.sex)].filter((value) => value && value !== "-" && value.trim() !== "");
  const sessionAppointments = new Set(animal.consultations.map((consultation) => consultation.appointmentId).filter(Boolean));

  return (
    <div className={`space-y-6 handheld:contents handheld:space-y-0 ${deleting ? "opacity-60" : ""}`}>
      <section id="fiche-identite" aria-labelledby="animal-title" className="scroll-mt-32 rounded-lg border border-animeo-border bg-white handheld:order-2 handheld:rounded-xl handheld:border-0">
        <div className="flex items-start gap-3 p-4 sm:gap-4 sm:p-5">
          <button type="button" onClick={() => photoInputRef.current?.click()} aria-label={photo ? `Remplacer la photo ${deNom(animal.name)}` : `Ajouter une photo ${deNom(animal.name)}`} className="group relative shrink-0 rounded-full">
            <SpeciesAvatar species={animal.species} name={animal.name} photo={photo} size={72} className="max-sm:h-14! max-sm:w-14!" />
            <span className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-animeo-border bg-white text-animeo-muted transition group-hover:text-animeo-dark">
              <Camera aria-hidden="true" className="h-3.5 w-3.5" />
            </span>
          </button>
          <input ref={photoInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhoto} className="sr-only" tabIndex={-1} aria-hidden="true" />
          <div className="group/copy min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <h2 id="animal-title" className="min-w-0 text-xl font-semibold text-animeo-dark">{animal.name}</h2>
              <CopyButton value={[animal.name, animal.species, animal.breed, ...facts].filter(Boolean).join(", ")} label={`les informations ${deNom(animal.name)}`} className="handheld:-my-2" />
            </div>
            <p className="mt-0.5 text-sm text-animeo-muted">{[animal.species, animal.breed].filter(Boolean).join(" · ")}</p>
            {facts.length > 0 ? (
              <p className="mt-1 flex flex-wrap gap-x-1.5 text-sm text-animeo-dark handheld:block">
                {facts.map((fact, index) => (
                  <span key={fact} className="inline-flex gap-x-1.5 handheld:inline">
                    <span>{fact.replace(/(\d) (?=\S)/g, "$1\u00a0")}</span>{" "}
                    {index < facts.length - 1 ? <span aria-hidden="true" className="text-animeo-subtle">· </span> : null}
                  </span>
                ))}
              </p>
            ) : null}
            {animal.place ? <p className="mt-1 text-sm text-animeo-muted">Vit au {animal.place.name}, {animal.place.city}</p> : null}
            {mapHref ? (
              <Link href={mapHref} aria-label={`Voir ${animal.name} sur la carte des clients`} className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-animeo underline-offset-4 hover:underline handheld:min-h-11">
                <MapPinned aria-hidden="true" className="h-4 w-4 shrink-0" />Voir sur la carte
              </Link>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1 handheld:-mr-2 handheld:gap-0">
            <Button type="button" variant="secondary" onClick={() => setEditing(true)} aria-label={`Modifier la fiche ${deNom(animal.name)}`} icon={<Pencil aria-hidden="true" className="h-4 w-4 handheld:h-5 handheld:w-5" />} className="handheld:w-11 handheld:border-0 handheld:bg-transparent handheld:px-0">
              <span className="handheld:sr-only">Modifier</span>
            </Button>
            <ActionMenuButton label={`Plus d’actions pour ${animal.name}`} items={menu} className="handheld:[&>button]:border-0 handheld:[&>button]:bg-transparent" />
          </div>
        </div>

        <dl className="grid border-t border-animeo-border-soft sm:grid-cols-2 handheld:mx-4 handheld:block handheld:divide-y handheld:divide-animeo-border-soft">
          <HealthField label="Antécédents" copyLabel="les antécédents" value={animal.history} />
          <HealthField label="Pathologies, sensibilités" copyLabel="les pathologies" value={animal.conditions} />
          <HealthField label="Traitements" copyLabel="les traitements" value={animal.treatments} />
          <HealthField label="Notes" copyLabel="les notes" value={animal.notes} highlight />
        </dl>
      </section>

      <section id="fiche-seances" aria-labelledby="sessions-title" className="scroll-mt-32 rounded-lg border border-animeo-border bg-white handheld:order-5 handheld:scroll-mt-[calc(var(--page-bar-h)+0.75rem)] handheld:rounded-xl handheld:border-0">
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
              return (
                <SessionItem key={consultation.id} consultation={consultation}>
                  <SessionDocuments
                    controller={documents}
                    animals={animals}
                    animalId={animal.id}
                    consultationId={consultation.id}
                    sessionLabel={`séance du ${consultation.date}`}
                  />
                </SessionItem>
              );
            })}
          </ol>
        )}
      </section>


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
          message={`Supprimer définitivement la fiche ${deNom(animal.name)} et son historique de séances ? Ses comptes rendus et ses documents restent sur la fiche du client. Cette action est irréversible.`}
          confirmLabel="Supprimer"
          onConfirm={deleteAnimal}
          onClose={() => setConfirmingDelete(false)}
        />
      ) : null}
    </div>
  );
}

function HealthField({ label, copyLabel, value, highlight = false }: { label: string; copyLabel: string; value: string; highlight?: boolean }) {
  const filled = value.trim() !== "";
  return (
    <div className={`group/copy relative border-animeo-border-soft px-4 py-3 sm:px-5 max-sm:border-t max-sm:first:border-t-0 sm:[&:nth-child(n+3)]:border-t sm:odd:border-r handheld:flex handheld:flex-wrap handheld:items-baseline handheld:justify-between handheld:gap-x-4 handheld:border-x-0! handheld:px-0 ${highlight && filled ? "bg-animeo-warning-soft/60 handheld:-mx-2 handheld:rounded-lg handheld:px-2" : ""}`}>
      <dt className={`text-xs font-medium handheld:text-[15px] handheld:font-normal ${highlight && filled ? "text-animeo-warning" : "text-animeo-muted"}`}>{label}</dt>
      <dd className={`mt-1 whitespace-pre-line text-sm handheld:mt-0 handheld:min-w-0 handheld:text-[15px] handheld:[overflow-wrap:anywhere] ${filled ? "text-animeo-dark" : "text-animeo-subtle"}`}>{filled ? value : "Rien de noté"}
        {filled ? <CopyButton value={value} label={copyLabel} className="absolute right-2 top-2 handheld:static handheld:-my-3 handheld:-mr-2.5 handheld:align-middle" /> : null}
      </dd>
    </div>
  );
}

const modeLook: Record<Consultation["mode"], { icon: ReactNode; dot: string }> = {
  Cabinet: { icon: <Building2 aria-hidden="true" className="h-3.5 w-3.5" />, dot: "bg-place-cabinet" },
  Domicile: { icon: <House aria-hidden="true" className="h-3.5 w-3.5" />, dot: "bg-place-home" },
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
