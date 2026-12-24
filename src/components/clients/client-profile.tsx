"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { AnimalEditModal } from "@/components/clients/animal-edit-modal";
import { AnimalRecord } from "@/components/clients/animal-record";
import { AnimalSideCards } from "@/components/clients/animal-side-cards";
import { ClientDocumentsCard, downloadFile, type DocumentsController } from "@/components/clients/client-documents";
import { ClientEditModal } from "@/components/clients/client-edit-modal";
import { MergeClientsModal } from "@/components/clients/merge-clients-modal";
import { ReminderScheduleModal, type ReminderFormValue } from "@/components/reminders/reminder-schedule-modal";
import { PageHeader } from "@/components/layout/page-header";
import { Archive, ArchiveRestore, ChevronLeft, Download, FilePlus, Mail, MapPin, MapPinned, Merge, Navigation, PawPrint, Pencil, Phone, Plus, Trash2 } from "lucide-react";
import { HandheldBackBar } from "@/components/layout/handheld-back-bar";
import { useMapLink } from "@/components/clients/use-map-link";
import { usePageActions } from "@/components/layout/page-actions";
import { ActionMenuButton, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { CopyButton } from "@/components/ui/copy-button";
import { Tabs } from "@/components/ui/tabs";
import { hasPermission } from "@/lib/auth/permissions";
import { archiveClientsAction, deleteClientAction, restoreClientsAction, updateAnimalPhotoAction, updateClientAction, upcomingAppointmentsOfClientsAction, type ClientContactInput } from "@/lib/clients-actions";
import { archiveConfirmationMessage, archivedOnLabel, CLIENT_ERASURE_EFFECTS } from "@/lib/client-archive";
import { toTelHref } from "@/lib/phone";
import { saveReminderAction } from "@/lib/reminders-actions";
import { notify } from "@/lib/notify";
import type { Animal, Client, ClientDocument, Consultation } from "@/data/clients";
import { hasModule } from "@/lib/modules";
import { deNom, pluralizeAnimals } from "@/lib/format";
import { SpeciesAvatar } from "@/components/ui/species-avatar";

type ClientProfileProps = {
  client: Client;
  // Présélectionne un animal précis à l'ouverture (ex. lien "Voir la fiche"
  // depuis un arrêt de tournée) — ignoré s'il ne correspond à aucun animal
  // de ce client.
  initialAnimalId?: string;
};

const animalPhotosStorageKey = "animeo-animal-photos-v1";

function animalPhotoKey(clientId: string, animalId: string) {
  return `${clientId}:${animalId}`;
}

export function ClientProfile({ client, initialAnimalId }: ClientProfileProps) {
  const currentModules = useCurrentUser()?.modules ?? [];
  const { openNewAppointment } = useAppointments();
  const router = useRouter();
  const currentUser = useCurrentUser();
  const canDelete = hasPermission(currentUser, "DELETE_CLIENTS");
  const [clientInfo, setClientInfo] = useState(client);
  const [animals, setAnimals] = useState(client.animals);
  const [selectedAnimalId, setSelectedAnimalId] = useState(() => {
    if (initialAnimalId && client.animals.some((animal) => animal.id === initialAnimalId)) return initialAnimalId;
    return client.animals[0]?.id ?? "";
  });
  const [animalPhotos, setAnimalPhotos] = useState<Record<string, string>>({});
  const [deletingClient, startDeletingClient] = useTransition();
  const [archiving, startArchiving] = useTransition();
  const [editingClient, setEditingClient] = useState(false);
  const [merging, setMerging] = useState(false);
  const [savingClient, setSavingClient] = useState(false);
  const [addingAnimal, setAddingAnimal] = useState(false);
  const [schedulingReminder, setSchedulingReminder] = useState(false);
  const [documents, setDocuments] = useState<ClientDocument[]>(client.documents ?? []);
  const [savingReminder, setSavingReminder] = useState(false);
  const selectedAnimal = animals.find((animal) => animal.id === selectedAnimalId) ?? animals[0];

  // Reprise des photos qu'une version précédente gardait dans ce navigateur
  // (RGPD-12) : celles des animaux de ce client partent en base — sauf si
  // l'animal en a déjà une —, puis quittent le navigateur.
  useEffect(() => {
    let legacy: Record<string, string>;
    try {
      legacy = JSON.parse(window.localStorage.getItem(animalPhotosStorageKey) ?? "{}") as Record<string, string>;
    } catch {
      return;
    }
    const mine = Object.entries(legacy).filter(([key]) => key.startsWith(`${client.id}:`));
    if (mine.length === 0) return;
    void (async () => {
      for (const [key, photo] of mine) {
        const animalId = key.slice(client.id.length + 1);
        const animal = client.animals.find((candidate) => candidate.id === animalId);
        if (animal && !animal.photo) {
          const result = await updateAnimalPhotoAction(animalId, photo);
          if (result.ok) setAnimalPhotos((current) => ({ ...current, [key]: photo }));
        }
        delete legacy[key];
      }
      try {
        if (Object.keys(legacy).length === 0) window.localStorage.removeItem(animalPhotosStorageKey);
        else window.localStorage.setItem(animalPhotosStorageKey, JSON.stringify(legacy));
      } catch {
        // Stockage indisponible : la reprise sera retentée à la prochaine ouverture.
      }
    })();
  }, [client.id, client.animals]);

  // « Programmer un rappel » : relié au vrai mécanisme de /dashboard/rappels
  // (AUDIT-PRODUIT-2026-08-30.md, finding P0 §6).
  async function saveReminder(value: ReminderFormValue) {
    setSavingReminder(true);
    const result = await saveReminderAction(value);
    setSavingReminder(false);

    if (!result.ok) {
      notify.error(result.error);
      return;
    }

    notify.success(`Un rappel a été programmé pour ${selectedAnimal?.name ?? "cet animal"}.`);
    setSchedulingReminder(false);
    // Visible aussitôt sur la carte « Prochain rappel ».
    setAnimals((current) => current.map((animal) => (animal.id === value.animalId
      ? { ...animal, reminders: [...animal.reminders, { dueDate: value.dueDate, note: value.note }].sort((first, second) => first.dueDate.localeCompare(second.dueDate)) }
      : animal)));
    router.refresh();
  }

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [archiveQuestion, setArchiveQuestion] = useState<string | null>(null);

  function deleteClient() {
    setConfirmingDelete(false);
    startDeletingClient(async () => {
      const result = await deleteClientAction(clientInfo.id);
      if (!result.ok) {
        notify.error(result.error);
        return;
      }
      router.push("/dashboard/clients");
      router.refresh();
    });
  }

  /** Archiver : la fiche sort de la liste, de la recherche et des relances ; rien n'est supprimé. */
  function askToArchive() {
    startArchiving(async () => {
      // Les rendez-vous à venir sont annoncés dans la question : il faut les
      // connaître avant de la poser.
      const upcoming = await upcomingAppointmentsOfClientsAction([clientInfo.id]);
      setArchiveQuestion(archiveConfirmationMessage(1, `${clientInfo.firstName} ${clientInfo.lastName}`, upcoming));
    });
  }

  function archiveClient() {
    setArchiveQuestion(null);
    startArchiving(async () => {
      const name = `${clientInfo.firstName} ${clientInfo.lastName}`;
      const result = await archiveClientsAction([clientInfo.id]);
      if (!result.ok) return void notify.error(result.error);
      setClientInfo((current) => ({ ...current, archivedAt: new Date().toISOString() }));
      notify.success(`${name} est archivé.`, { action: { label: "Annuler", onClick: restoreClient } });
      router.refresh();
    });
  }

  function restoreClient() {
    startArchiving(async () => {
      const result = await restoreClientsAction([clientInfo.id]);
      if (!result.ok) return void notify.error(result.error);
      setClientInfo((current) => ({ ...current, archivedAt: null }));
      notify.success(`${clientInfo.firstName} ${clientInfo.lastName} est de retour dans la liste.`);
      router.refresh();
    });
  }

  async function saveClientInfo(input: ClientContactInput, allowDuplicate: boolean) {
    setSavingClient(true);
    const result = await updateClientAction(clientInfo.id, input, { allowDuplicate });
    setSavingClient(false);
    if (!result.ok) {
      if (result.duplicate) return { duplicateError: result.error };
      notify.error(result.error);
      return;
    }
    setClientInfo((current) => ({ ...current, ...result.client, animals: current.animals }));
    notify.success("Fiche client mise à jour.");
    setEditingClient(false);
    router.refresh();
  }

  function handleAnimalAdded(created: Animal) {
    setAnimals((current) => sortAnimals([...current, created]));
    setSelectedAnimalId(created.id);
    notify.success(`${created.name} a été ajouté à la fiche.`);
    setAddingAnimal(false);
    router.refresh();
  }

  function handleAnimalDeleted(animalId: string) {
    const next = animals.filter((animal) => animal.id !== animalId);
    setAnimals(next);
    if (selectedAnimal?.id === animalId) setSelectedAnimalId(next[0]?.id ?? "");
    // Ses documents restent sur la fiche du client, sans animal ni séance.
    setDocuments((current) => current.map((document) => (document.animalId === animalId ? { ...document, animalId: null, consultationId: null } : document)));
    router.refresh();
  }

  function handleAnimalUpdated(updated: Animal) {
    setAnimals((current) => sortAnimals(current.map((animal) => (animal.id === updated.id ? { ...updated, reminders: animal.reminders } : animal))));
    notify.success(`Fiche ${deNom(updated.name)} mise à jour.`);
    router.refresh();
  }

  /** Enregistrée en base (RGPD-12) ; affichée aussitôt, retirée si le serveur refuse. */
  async function updateAnimalPhoto(animalId: string, photo: string | null) {
    const key = animalPhotoKey(client.id, animalId);
    const previous = animalPhotos;
    setAnimalPhotos((current) => ({ ...current, [key]: photo ?? "" }));
    const result = await updateAnimalPhotoAction(animalId, photo);
    if (!result.ok) {
      setAnimalPhotos(previous);
      notify.error(result.error);
      return;
    }
    notify.success(photo ? "Photo de l’animal enregistrée." : "Photo supprimée. Le pictogramme par défaut est de nouveau utilisé.");
  }

  const documentsController: DocumentsController = {
    clientId: clientInfo.id,
    documents,
    onAdded: (document) => setDocuments((current) => [document, ...current]),
    onUpdated: (document) => setDocuments((current) => current.map((item) => (item.id === document.id ? document : item))),
    onRemoved: (documentId) => setDocuments((current) => current.filter((item) => item.id !== documentId)),
  };
  const consultationLabels = new Map(animals.flatMap((animal) => animal.consultations.map((consultation) => [consultation.id, `séance du ${consultation.date}`] as const)));
  const fullName = `${clientInfo.firstName} ${clientInfo.lastName}`;
  const phoneHref = toTelHref(clientInfo.phone) ?? undefined;
  const showReminder = hasModule(currentModules, "REMINDERS");
  const newAppointment = () => openNewAppointment(undefined, { clientId: clientInfo.id, animalId: selectedAnimal?.id });
  const [addingDocument, setAddingDocument] = useState(false);
  usePageActions([
    { id: "appointment", label: `Rendez-vous pour ${clientInfo.firstName || fullName}`, run: newAppointment },
    { id: "add-animal", label: "Ajouter un animal", icon: <PawPrint aria-hidden="true" className="h-[22px] w-[22px]" />, run: () => setAddingAnimal(true) },
    { id: "add-document", label: "Ajouter un document", icon: <FilePlus aria-hidden="true" className="h-[22px] w-[22px]" />, run: () => setAddingDocument(true) },
  ]);
  // Du plus récent au plus ancien ; une séance annulée ne dit rien de l'animal.
  const lastSession = selectedAnimal?.consultations.find((consultation) => consultation.status !== "Annulé");
  const directions = clientInfo.address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(clientInfo.address)}` : null;

  // Position relue au serveur : elle suit l'adresse dès qu'elle est modifiée.
  const mapHref = useMapLink(client.mapLinks?.client);

  const moreActions: ActionMenuItem[] = [
    clientInfo.archivedAt
      ? { label: "Restaurer", icon: <ArchiveRestore aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: restoreClient, disabled: archiving }
      : { label: "Archiver", icon: <Archive aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: askToArchive, disabled: archiving },
    // Droit d'accès du client (RGPD-07) : sa fiche, ses animaux, ses
    // rendez-vous, ses comptes rendus et ses documents, en un fichier.
    { label: "Exporter ses données", icon: <Download aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => downloadFile(`/api/clients/${clientInfo.id}/export`) },
    // Même droit que la suppression : la fusion retire une des deux fiches.
    ...(canDelete ? [{ label: "Fusionner avec une autre fiche", icon: <Merge aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setMerging(true) }] : []),
    ...(canDelete ? [{ label: "Supprimer le client", icon: <Trash2 aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setConfirmingDelete(true), destructive: true, disabled: deletingClient }] : []),
  ];

  return (
    <>
      {/* Au doigt (chantier téléphone et tablette, lot 3) : le nom et le
          retour sur une rangée, puis de quoi appeler et s'y rendre. */}
      <HandheldBackBar title={fullName} href="/dashboard/clients" backLabel="Retour aux clients" backClassName="md:hidden">
        <ActionMenuButton
          label={`Plus d’actions pour ${fullName}`}
          variant="quiet"
          items={[
            { label: "Modifier les coordonnées", icon: <Pencil aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setEditingClient(true) },
            ...moreActions,
          ]}
        />
      </HandheldBackBar>
      {phoneHref || directions || mapHref ? (
        <div className="mb-3 mt-1 hidden auto-cols-fr grid-flow-col gap-2 handheld:grid" data-testid="client-quick-actions">
          {phoneHref ? <a href={phoneHref} className={quickActionClassName}><Phone aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />Appeler</a> : null}
          {directions ? <a href={directions} target="_blank" rel="noopener noreferrer" className={quickActionClassName}><Navigation aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />Itinéraire</a> : null}
          {mapHref ? <Link href={mapHref} aria-label="Voir sur la carte des clients" className={quickActionClassName}><MapPinned aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />Carte</Link> : null}
        </div>
      ) : null}

      <div className="contents handheld:hidden">
        <Link href="/dashboard/clients" className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-animeo-muted transition hover:text-animeo-dark sm:min-h-0">
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          Clients
        </Link>

        <PageHeader
          title={fullName}
          description={`${capitalizeFirst(pluralizeAnimals(animals.length))} · ${clientInfo.status === "Actif" ? "client actif" : "client inactif"}`}
        />
      </div>

      {clientInfo.archivedAt ? (
        <div role="status" className="mb-6 flex flex-col gap-3 rounded-lg handheld:mb-3 handheld:rounded-xl border border-animeo-border bg-animeo-bg px-4 py-3 text-sm text-animeo-dark sm:flex-row sm:items-center sm:justify-between">
          <p>
            <strong className="font-semibold">{archivedOnLabel(clientInfo.archivedAt)}.</strong>{" "}
            Il n’apparaît plus dans la liste, la recherche, la carte ni les relances. Son historique est conservé.
          </p>
          <Button type="button" variant="secondary" onClick={restoreClient} disabled={archiving} className="shrink-0">
            {archiving ? "Restauration…" : "Restaurer"}
          </Button>
        </div>
      ) : null}

      {/* Les coordonnées et ce qu'on fait de la fiche, sur une seule bande. */}
      <section aria-label="Coordonnées" className="mb-6 flex flex-col gap-4 rounded-lg handheld:hidden border border-animeo-border bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <ul className="flex min-w-0 flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:gap-x-6">
          <ContactItem icon={<Phone aria-hidden="true" className="h-4 w-4" />} copyLabel="le téléphone" label="Téléphone" value={clientInfo.phone} href={toTelHref(clientInfo.phone) ?? undefined} />
          <ContactItem icon={<Mail aria-hidden="true" className="h-4 w-4" />} copyLabel="l’email" label="Email" value={clientInfo.email} href={clientInfo.email ? `mailto:${clientInfo.email}` : undefined} />
          <ContactItem icon={<MapPin aria-hidden="true" className="h-4 w-4" />} copyLabel="l’adresse" label="Adresse" value={clientInfo.address} />
          {mapHref ? (
            <li>
              <Link href={mapHref} className="inline-flex items-center gap-2 font-medium text-animeo underline-offset-4 hover:underline"><MapPinned aria-hidden="true" className="h-4 w-4 shrink-0" />Voir sur la carte</Link>
            </li>
          ) : null}
        </ul>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" onClick={newAppointment} icon={<Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.75} />}>
            Nouveau rendez-vous
          </Button>
          <Button type="button" variant="secondary" onClick={() => setEditingClient(true)} icon={<Pencil aria-hidden="true" className="h-4 w-4" />} aria-label={`Modifier les coordonnées ${deNom(fullName)}`}>
            <span className="max-sm:sr-only">Modifier</span>
          </Button>
          <ActionMenuButton label={`Plus d’actions pour ${fullName}`} items={moreActions} />
        </div>
      </section>

      {/* Un onglet par animal : la fiche suit l'animal choisi. */}
      <div className={`mb-6 flex items-end gap-3 border-b border-animeo-border handheld:mb-3 ${animals.length === 1 ? "handheld:hidden" : ""}`}>
        {animals.length > 0 ? (
          <Tabs
            label="Animaux"
            variant="underline"
            idPrefix="animal"
            value={selectedAnimal?.id ?? ""}
            onChange={setSelectedAnimalId}
            className="min-w-0 flex-1"
            tabs={animals.map((animal) => ({
              id: animal.id,
              label: animal.name,
              icon: <SpeciesAvatar species={animal.species} name={animal.name} photo={animalPhotos[animalPhotoKey(clientInfo.id, animal.id)] ?? animal.photo} size={28} />,
            }))}
          />
        ) : <p className="min-h-11 flex-1 py-3 text-sm text-animeo-muted">Aucun animal sur cette fiche.</p>}
        <Button type="button" variant="ghost" onClick={() => setAddingAnimal(true)} icon={<Plus aria-hidden="true" className="h-4 w-4" />} className="mb-1 shrink-0 handheld:hidden">
          <span className="max-sm:sr-only">Ajouter un animal</span>
        </Button>
      </div>

      {/* Au doigt, une seule colonne, dans l'ordre d'une visite : la dernière
          séance, l'animal, les coordonnées, puis rappel, documents et
          séances. `contents` et `order` : rien n'est dessiné deux fois. */}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px] handheld:flex handheld:flex-col handheld:items-stretch handheld:gap-3">
        {lastSession ? <LastSessionCard session={lastSession} count={selectedAnimal?.consultations.length ?? 0} /> : null}
        {selectedAnimal ? (
          <div role="tabpanel" id={`animal-panel-${selectedAnimal.id}`} aria-labelledby={`animal-tab-${selectedAnimal.id}`} className="min-w-0 handheld:contents">
            <AnimalRecord
              key={selectedAnimal.id}
              animal={selectedAnimal}
              animals={animals}
              clientId={clientInfo.id}
              mapHref={client.mapLinks?.animals[selectedAnimal.id] ?? client.mapLinks?.client}
              photo={animalPhotos[animalPhotoKey(clientInfo.id, selectedAnimal.id)] ?? selectedAnimal.photo}
              canDelete={canDelete}
              documents={documentsController}
              onPhotoChange={(photo) => updateAnimalPhoto(selectedAnimal.id, photo)}
              onAnimalUpdated={handleAnimalUpdated}
              onAnimalDeleted={handleAnimalDeleted}
            />
          </div>
        ) : (
          <div className="rounded-lg border border-animeo-border bg-white p-8 text-center handheld:order-2 handheld:rounded-xl handheld:border-0">
            <p className="font-semibold text-animeo-dark">Aucun animal associé à ce client.</p>
            <div className="mt-4 flex justify-center">
              <Button type="button" variant="secondary" onClick={() => setAddingAnimal(true)} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>Ajouter un animal</Button>
            </div>
          </div>
        )}

        <section aria-label="Coordonnées" className="order-3 hidden rounded-xl bg-animeo-surface px-4 py-1 handheld:block" data-testid="client-contact-card">
          <ul className="divide-y divide-animeo-border-soft">
            <ContactRow icon={<Phone aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />} copyLabel="le téléphone" label="Téléphone" value={clientInfo.phone} href={phoneHref} />
            <ContactRow icon={<Mail aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />} copyLabel="l’email" label="Email" value={clientInfo.email} href={clientInfo.email ? `mailto:${clientInfo.email}` : undefined} />
            <ContactRow icon={<MapPin aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />} copyLabel="l’adresse" label="Adresse" value={clientInfo.address} />
            {!clientInfo.phone && !clientInfo.email && !clientInfo.address ? (
              <li>
                <button type="button" onClick={() => setEditingClient(true)} className="flex min-h-12 w-full items-center text-left text-[15px] font-semibold text-[var(--theme-sidebar-active-text)]">Ajouter ses coordonnées</button>
              </li>
            ) : null}
          </ul>
        </section>

        <aside className="grid min-w-0 grid-cols-1 gap-6 xl:sticky xl:top-[calc(var(--content-top)+0.5rem)] handheld:order-4 handheld:gap-3" aria-label="Documents et rappel">
          <div className="handheld:order-2">
            <ClientDocumentsCard controller={documentsController} animals={animals} consultationLabels={consultationLabels} selectedAnimalId={selectedAnimal?.id} adding={addingDocument} onAddingChange={setAddingDocument} />
          </div>
          {selectedAnimal ? (
            <div className="handheld:order-1 handheld:empty:hidden">
              <AnimalSideCards animal={selectedAnimal} onScheduleReminder={() => setSchedulingReminder(true)} showReminder={showReminder} />
            </div>
          ) : null}
        </aside>
      </div>

      {confirmingDelete ? (
        <ConfirmModal
          title="Supprimer ce client ?"
          message={`Supprimer définitivement la fiche ${deNom(fullName)} et tous ses animaux ? ${CLIENT_ERASURE_EFFECTS} Cette action est irréversible.`}
          confirmLabel="Supprimer"
          onConfirm={deleteClient}
          onClose={() => setConfirmingDelete(false)}
        />
      ) : null}

      {archiveQuestion ? (
        <ConfirmModal title="Archiver ce client ?" message={archiveQuestion} confirmLabel="Archiver" destructive={false} onConfirm={archiveClient} onClose={() => setArchiveQuestion(null)} />
      ) : null}

      {merging ? (
        <MergeClientsModal
          client={clientInfo}
          onClose={() => setMerging(false)}
          onMerged={(keptId) => {
            setMerging(false);
            notify.success("Fiches fusionnées");
            if (keptId === clientInfo.id) router.refresh();
            else router.push(`/dashboard/clients/${keptId}`);
          }}
        />
      ) : null}

      {editingClient ? (
        <ClientEditModal client={clientInfo} saving={savingClient} onClose={() => setEditingClient(false)} onSave={saveClientInfo} />
      ) : null}

      {schedulingReminder && selectedAnimal ? (
        <ReminderScheduleModal
          clients={[{ id: clientInfo.id, name: fullName, animals: [{ id: selectedAnimal.id, name: selectedAnimal.name, species: selectedAnimal.species }] }]}
          saving={savingReminder}
          onClose={() => setSchedulingReminder(false)}
          onSave={saveReminder}
        />
      ) : null}

      {addingAnimal ? (
        <AnimalEditModal clientId={clientInfo.id} onClose={() => setAddingAnimal(false)} onSaved={handleAnimalAdded} />
      ) : null}
    </>
  );
}

function ContactItem({ icon, label, copyLabel, value, href }: { icon: React.ReactNode; label: string; copyLabel: string; value: string; href?: string }) {
  if (!value) return null;
  return (
    <li className="group/copy flex min-w-0 items-start gap-2">
      <span className="mt-0.5 shrink-0 text-animeo-muted">{icon}</span>
      <span className="sr-only">{label} :</span>
      {href ? (
        <a href={href} className="min-w-0 break-words font-medium text-animeo-dark underline-offset-4 hover:underline">{value}</a>
      ) : (
        <span className="min-w-0 break-words text-animeo-dark">{value}</span>
      )}
      <CopyButton value={value} label={copyLabel} className="-my-1 -ml-1" />
    </li>
  );
}

/** Ligne de la carte des coordonnées, au doigt : la ligne appelle ou écrit, le bouton à droite copie. */
function ContactRow({ icon, label, copyLabel, value, href }: { icon: React.ReactNode; label: string; copyLabel: string; value: string; href?: string }) {
  if (!value) return null;
  const content = (
    <>
      <span className="shrink-0 text-animeo-dark">{icon}</span>
      <span className="sr-only">{label} :</span>
      <span className="min-w-0 [overflow-wrap:anywhere]">{value}</span>
    </>
  );
  const rowClassName = "flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2.5 text-[15px] text-animeo-dark";
  return (
    <li className="group/copy flex items-center gap-1">
      {href ? <a href={href} className={`${rowClassName} active:bg-animeo-bg`}>{content}</a> : <p className={rowClassName}>{content}</p>}
      <CopyButton value={value} label={copyLabel} className="handheld:-mr-2.5" />
    </li>
  );
}

/** Ce qui s'est passé la dernière fois, avant de frapper à la porte. */
function LastSessionCard({ session, count }: { session: Consultation; count: number }) {
  return (
    <section aria-labelledby="last-session-title" className="order-1 hidden rounded-xl bg-animeo-surface p-4 handheld:block" data-testid="last-session">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="last-session-title" className="shrink-0 text-base font-semibold text-animeo-dark">Dernière séance</h2>
        <p className="text-sm text-animeo-muted">{session.date}</p>
      </div>
      <p className={`mt-2 whitespace-pre-line text-[15px] ${session.summary ? "line-clamp-5 text-animeo-dark" : "text-animeo-muted"}`}>{session.summary || session.service}</p>
      {count > 1 || (session.summary?.length ?? 0) > 200 ? (
        <a href="#fiche-seances" className="mt-3.5 flex min-h-12 items-center justify-center rounded-lg bg-[var(--theme-sidebar-active-bg)] px-3 text-[15px] font-semibold text-[var(--theme-sidebar-active-text)] transition active:scale-[0.98]">
          {count > 1 ? `Toutes les séances (${count})` : "Lire la suite"}
        </a>
      ) : null}
    </section>
  );
}

const quickActionClassName = "flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[var(--theme-sidebar-active-bg)] px-2 text-[15px] font-semibold text-[var(--theme-sidebar-active-text)] transition active:scale-[0.98]";

function capitalizeFirst(text: string): string {
  return text.charAt(0).toLocaleUpperCase("fr-FR") + text.slice(1);
}

/** Animaux par ordre alphabétique, comme le serveur les renvoie (accents et majuscules ignorés). */
function sortAnimals(animals: Animal[]): Animal[] {
  return [...animals].sort((first, second) => first.name.localeCompare(second.name, "fr", { sensitivity: "base" }));
}
