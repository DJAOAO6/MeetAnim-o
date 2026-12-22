"use client";

import { candidateWords, queryWords, scoreMatch } from "@/lib/fuzzy-match";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HandheldPageBar } from "@/components/layout/handheld-page-bar";
import { usePageActions } from "@/components/layout/page-actions";
import { useOpenedClientId } from "@/components/clients/use-opened-client";
import { ActionMenuButton } from "@/components/ui/action-menu";
import { ChevronRight, FolderArchive, ListChecks, Plus, Trash2, Upload, UserPlus, Users } from "lucide-react";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { NewClientModal } from "@/components/clients/new-client-modal";
import { ClientImportModal } from "@/components/clients/client-import-modal";
import { PageHeader } from "@/components/layout/page-header";
import { Button, buttonBaseClassName, buttonSizeClassName, buttonVariantClassName } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { FilterChoices, FiltersButton, FilterSection, SearchField } from "@/components/ui/filters-popover";
import { SplitButton } from "@/components/ui/split-button";
import { animalSpeciesList, type AnimalSpecies } from "@/data/species";
import { hasPermission } from "@/lib/auth/permissions";
import { useDismissedDuplicates } from "@/components/clients/duplicate-pairs";
import { SelectionBar, SelectionBarSpacer } from "@/components/ui/selection-bar";
import { archiveClientsAction, deleteClientsAction, restoreClientsAction, upcomingAppointmentsOfClientsAction } from "@/lib/clients-actions";
import { archiveConfirmationMessage, CLIENT_ERASURE_EFFECTS } from "@/lib/client-archive";
import { notify } from "@/lib/notify";
import type { Animal, Client } from "@/data/clients";
import { hasModule } from "@/lib/modules";
import { pluralizeAnimals } from "@/lib/format";
import { SpeciesAvatar } from "@/components/ui/species-avatar";

type ClientsListProps = {
  clients: Client[];
  /** Sans rendez-vous depuis trois ans : à archiver ou supprimer s'ils ne reviendront pas (RGPD-06). */
  inactiveIds?: string[];
  initialQuery?: string;
  /** Ouvre le formulaire « Nouveau client » à l'arrivée. */
  initialCreating?: boolean;
  /** Documents gardés après la suppression de leur client : un accès sous la liste s'il y en a. */
  keptDocumentCount?: number;
  /** Paires de fiches semblables (chantier 6), seulement pour qui peut fusionner. */
  duplicateKeys?: string[];
};

type SpeciesFilter = "Tous" | AnimalSpecies;
// « Archivés » (chantier C5) : les seuls à montrer les fiches archivées,
// qu'aucun autre filtre ne fait réapparaître.
type StatusFilter = "Tous les statuts" | "Actif" | "Inactif" | "Archivés" | "Sans rendez-vous depuis 3 ans";
type SortOption = "name" | "recent";

const sortLabels: Record<SortOption, string> = { name: "Nom (A → Z)", recent: "Ajout récent" };

export function ClientsList({ clients, inactiveIds = [], initialQuery = "", initialCreating = false, keptDocumentCount = 0, duplicateKeys = [] }: ClientsListProps) {
  const inactiveSet = useMemo(() => new Set(inactiveIds), [inactiveIds]);
  const currentUser = useCurrentUser();
  const canDelete = hasPermission(currentUser, "DELETE_CLIENTS");
  const router = useRouter();
  // Sur tablette, la liste reste à côté de la fiche ouverte.
  const openedId = useOpenedClientId() ?? null;

  const [localClients, setLocalClients] = useState(clients);
  // Les créations/suppressions individuelles s'appliquent en optimiste sur
  // localClients (voir plus bas), mais un import en masse ne connaît que des
  // compteurs, pas les fiches elles-mêmes — router.refresh() redonne au
  // Server Component parent des `clients` à jour, qu'il faut resynchroniser
  // ici plutôt que de rester bloqué sur l'état du tout premier rendu.
  // Ajustement pendant le rendu (recommandation React officielle pour "reset
  // un état local quand une prop change") plutôt qu'un effet, qui
  // déclencherait un rendu en cascade évitable.
  const [previousClients, setPreviousClients] = useState(clients);
  if (clients !== previousClients) {
    setPreviousClients(clients);
    setLocalClients(clients);
  }
  const [query, setQuery] = useState(initialQuery);
  // Une nouvelle recherche de l'en-tête (?q=) alors que la liste est déjà
  // affichée : elle remplace le filtre en cours.
  const [previousInitialQuery, setPreviousInitialQuery] = useState(initialQuery);
  if (initialQuery !== previousInitialQuery) {
    setPreviousInitialQuery(initialQuery);
    setQuery(initialQuery);
  }
  const [speciesFilter, setSpeciesFilter] = useState<SpeciesFilter>("Tous");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("Tous les statuts");
  const [sortBy, setSortBy] = useState<SortOption>("name");
  const activeFilterCount = (speciesFilter !== "Tous" ? 1 : 0) + (statusFilter !== "Tous les statuts" ? 1 : 0);
  const [creatingClient, setCreatingClient] = useState(initialCreating);
  const [importingClients, setImportingClients] = useState(false);
  // Suppression façon Gmail : jamais de bouton visible sur une fiche. Les
  // cases à cocher elles-mêmes restent masquées tant que le mode sélection
  // n'est pas activé explicitement (bouton "Sélectionner") — pas seulement
  // le bandeau d'action groupée, qui n'apparaît qu'une fois une sélection faite.
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // Les deux questions de la barre de sélection, posées dans une fenêtre du logiciel.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [archiveQuestion, setArchiveQuestion] = useState<string | null>(null);
  const [deletingSelected, startDeleteSelected] = useTransition();
  const [archiving, startArchiving] = useTransition();
  const archivedCount = localClients.filter((client) => client.archivedAt !== null).length;

  // Changer de statut vide la sélection : une fiche cochée qui sort de la
  // liste ne doit pas rester sélectionnée sans qu'on la voie.
  function changeStatusFilter(next: StatusFilter) {
    setStatusFilter(next);
    setSelectedIds(new Set());
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }

  // Mots cherchables de chaque fiche, normalisés une fois par liste : même
  // recherche tolérante que l'en-tête (« helene » trouve « Hélène »).
  const searchIndex = useMemo(
    () => new Map(localClients.map((client) => [client.id, candidateWords([client.firstName, client.lastName, client.city, ...client.animals.map((animal) => animal.name)], [client.phone])])),
    [localClients],
  );

  const filteredClients = useMemo(() => {
    const words = queryWords(query);
    const scores = new Map<string, number>();

    const filtered = localClients.filter((client) => {
      if (words.length > 0) {
        const score = scoreMatch(words, searchIndex.get(client.id) ?? []);
        if (score === 0) return false;
        scores.set(client.id, score);
      }
      const matchesSpecies = speciesFilter === "Tous" || client.animals.some((animal) => animal.species === speciesFilter);
      const matchesStatus = statusFilter === "Archivés"
        ? client.archivedAt !== null
        : statusFilter === "Sans rendez-vous depuis 3 ans"
          ? client.archivedAt === null && inactiveSet.has(client.id)
          : client.archivedAt === null && (statusFilter === "Tous les statuts" || client.status === statusFilter);
      return matchesSpecies && matchesStatus;
    });

    const sorted = [...filtered];
    if (sortBy === "name") {
      sorted.sort((first, second) => `${first.lastName} ${first.firstName}`.localeCompare(`${second.lastName} ${second.firstName}`, "fr"));
    } else {
      sorted.sort((first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime());
    }
    // Pendant une recherche, les meilleures correspondances d'abord (le tri
    // choisi départage les ex æquo).
    if (words.length > 0) sorted.sort((first, second) => (scores.get(second.id) ?? 0) - (scores.get(first.id) ?? 0));

    return sorted;
  }, [localClients, searchIndex, query, speciesFilter, statusFilter, sortBy, inactiveSet]);
  const inactiveCount = localClients.filter((client) => client.archivedAt === null && inactiveSet.has(client.id)).length;

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    const visibleIds = filteredClients.map((client) => client.id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

    setSelectedIds((current) => {
      const next = new Set(current);
      visibleIds.forEach((id) => {
        if (allVisibleSelected) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  }

  function deleteSelected() {
    setConfirmingDelete(false);
    const ids = Array.from(selectedIds);
    startDeleteSelected(async () => {
      const result = await deleteClientsAction(ids);
      if (result.deletedIds.length > 0) {
        const deletedSet = new Set(result.deletedIds);
        setLocalClients((current) => current.filter((client) => !deletedSet.has(client.id)));
        setSelectedIds((current) => {
          const next = new Set(current);
          result.deletedIds.forEach((id) => next.delete(id));
          return next;
        });
      }
      if (result.failedNames.length === 0) {
        notify.success(result.deletedIds.length > 1 ? `${result.deletedIds.length} clients ont été supprimés.` : "Le client a été supprimé.");
        setSelectionMode(false);
      } else {
        notify.error(`Échec pour : ${result.failedNames.join(", ")}.`);
      }
      router.refresh();
    });
  }

  /** Marque localement les fiches archivées ou restaurées, sans attendre le rechargement. */
  function markArchived(ids: string[], archivedAt: string | null) {
    const changed = new Set(ids);
    setLocalClients((current) => current.map((client) => (changed.has(client.id) ? { ...client, archivedAt } : client)));
    setSelectedIds((current) => new Set([...current].filter((id) => !changed.has(id))));
  }

  function restore(ids: string[], message: string) {
    startArchiving(async () => {
      const result = await restoreClientsAction(ids);
      if (!result.ok) return void notify.error(result.error);
      markArchived(ids, null);
      notify.success(message);
      router.refresh();
    });
  }

  /**
   * Archivage groupé : la confirmation annonce les rendez-vous à venir (ils
   * sont conservés), puis un toast propose « Annuler » pendant 8 s.
   */
  function askToArchiveSelected() {
    const ids = Array.from(selectedIds);
    startArchiving(async () => {
      // Les rendez-vous à venir sont annoncés dans la question : il faut les
      // connaître avant de la poser.
      const upcoming = await upcomingAppointmentsOfClientsAction(ids);
      const single = ids.length === 1 ? localClients.find((client) => client.id === ids[0]) : undefined;
      setArchiveQuestion(archiveConfirmationMessage(ids.length, single ? `${single.firstName} ${single.lastName}` : null, upcoming));
    });
  }

  function archiveSelected() {
    setArchiveQuestion(null);
    const ids = Array.from(selectedIds);
    startArchiving(async () => {
      const result = await archiveClientsAction(ids);
      if (!result.ok) return void notify.error(result.error);
      markArchived(result.ids, new Date().toISOString());
      setSelectionMode(false);
      const count = result.ids.length;
      notify.success(count > 1 ? `${count} clients archivés.` : "Client archivé.", {
        action: { label: "Annuler", onClick: () => restore(result.ids, count > 1 ? `${count} clients restaurés.` : "Client restauré.") },
      });
      router.refresh();
    });
  }

  function restoreSelected() {
    const ids = Array.from(selectedIds);
    restore(ids, ids.length > 1 ? `${ids.length} clients restaurés.` : "Client restauré.");
    setSelectionMode(false);
  }

  /** Nouveau client (et ses animaux) enregistré : sa fiche s'ouvre. */
  function openNewClient(client: Client) {
    setLocalClients((current) => [client, ...current]);
    setCreatingClient(false);
    notify.success(`${client.firstName} ${client.lastName} a été ajouté${client.animals.length ? `, avec ${pluralizeAnimals(client.animals.length)}` : ""}.`);
    router.push(`/dashboard/clients/${client.id}`);
  }

  // À côté d'une fiche, le « + » porte les actions de la fiche ; « Nouveau
  // client » passe alors dans le « ⋯ » de la liste.
  usePageActions(openedId ? [] : [
    { id: "new-client", label: "Nouveau client", icon: <UserPlus aria-hidden="true" className="h-[22px] w-[22px]" />, run: () => setCreatingClient(true) },
  ]);

  const activeCount = localClients.length - archivedCount;
  const filtering = query.trim() !== "" || speciesFilter !== "Tous" || statusFilter !== "Tous les statuts";

  const countLabel = filtering
    ? `${filteredClients.length} sur ${activeCount} client${activeCount > 1 ? "s" : ""}`
    : `${filteredClients.length} client${filteredClients.length > 1 ? "s" : ""}`;

  return (
    <>
      <HandheldPageBar className="pl-4">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight text-animeo-dark">Clients</h1>
          <p className="truncate text-[13px] leading-tight text-animeo-muted">{countLabel}</p>
        </div>
        {selectionMode ? (
          <Button type="button" variant="ghost" active onClick={exitSelectionMode} className="shrink-0">Terminé</Button>
        ) : (
          <ActionMenuButton
            label="Plus d’actions sur les clients"
            variant="quiet"
            items={[
              ...(openedId ? [{ label: "Nouveau client", icon: <UserPlus aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setCreatingClient(true) }] : []),
              { label: "Sélectionner des clients", icon: <ListChecks aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setSelectionMode(true), disabled: filteredClients.length === 0 },
              ...(hasModule(currentUser?.modules, "CLIENT_IMPORT") ? [{ label: "Importer des clients", icon: <Upload aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setImportingClients(true) }] : []),
            ]}
          />
        )}
      </HandheldPageBar>
      {/* Une seule ligne sur ordinateur : titre | recherche | Filtres |
          Nouveau client. Espèce, statut et tri sont rangés dans « Filtres »
          (refonte de décembre 2026) : trois listes toujours affichées pour
          un usage occasionnel. */}
      <div className="contents handheld:mb-3 handheld:mt-1 handheld:block handheld:[&_h1]:hidden handheld:[&_p]:hidden handheld:[&>header]:mb-0 handheld:[&>header]:gap-0">
      <PageHeader
        title="Clients"
        description="Vos propriétaires et leurs animaux."
        toolbar={(
          <>
            <SearchField
              label="Rechercher un client"
              value={query}
              onChange={setQuery}
              placeholder="Nom, animal, ville ou téléphone…"
              className="flex-1 basis-48 lg:max-w-md handheld:basis-0 handheld:max-w-none handheld:[&_input]:h-12 handheld:[&_input]:rounded-lg handheld:[&_input]:border-transparent handheld:[&_input]:text-base handheld:[&_input]:text-ellipsis"
            />
            <FiltersButton
              handheldSheet
              activeCount={activeFilterCount}
              canReset={activeFilterCount > 0 || sortBy !== "name"}
              onReset={() => { setSpeciesFilter("Tous"); changeStatusFilter("Tous les statuts"); setSortBy("name"); }}
              resultLabel={`${filteredClients.length} client${filteredClients.length > 1 ? "s" : ""}`}
            >
              <FilterSection title="Espèce">
                <FilterChoices
                  name="clients-espece"
                  value={speciesFilter}
                  onChange={setSpeciesFilter}
                  options={[{ value: "Tous", label: "Toutes" }, ...animalSpeciesList.map((species) => ({ value: species, label: species }))]}
                />
              </FilterSection>
              <FilterSection title="Statut">
                <FilterChoices
                  name="clients-statut"
                  value={statusFilter}
                  onChange={changeStatusFilter}
                  options={[
                    { value: "Tous les statuts", label: "Tous" },
                    { value: "Actif", label: "Actifs" },
                    { value: "Inactif", label: "Inactifs" },
                    { value: "Archivés", label: "Archivés", count: archivedCount },
                    ...(inactiveCount > 0 ? [{ value: "Sans rendez-vous depuis 3 ans" as const, label: "Sans rendez-vous depuis 3 ans", count: inactiveCount }] : []),
                  ]}
                />
              </FilterSection>
              <FilterSection title="Trier par">
                <FilterChoices
                  name="clients-tri"
                  value={sortBy}
                  onChange={setSortBy}
                  options={Object.entries(sortLabels).map(([value, label]) => ({ value: value as SortOption, label }))}
                />
              </FilterSection>
            </FiltersButton>
            {/* Une seule action pleine. L'import, plus rare, est rangé dans le
                menu accolé — quand le module est ouvert ; sinon, un simple
                bouton, un menu vide n'ayant pas de sens. Au doigt, « Nouveau
                client » est dans le « + » et l'import dans le « ⋯ » de la barre. */}
            <div className="handheld:hidden">
              {hasModule(currentUser?.modules, "CLIENT_IMPORT") ? (
                <SplitButton
                  icon={<Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.75} />}
                  onClick={() => setCreatingClient(true)}
                  menuLabel="Autres façons d’ajouter des clients"
                  items={[
                    { label: "Nouveau client", icon: <UserPlus aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setCreatingClient(true) },
                    { label: "Importer des clients", icon: <Upload aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => setImportingClients(true) },
                  ]}
                >
                  Nouveau client
                </SplitButton>
              ) : (
                <Button type="button" onClick={() => setCreatingClient(true)} icon={<Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.75} />} className="whitespace-nowrap">Nouveau client</Button>
              )}
            </div>
          </>
        )}
      />
      </div>

      {canDelete ? <DuplicatesNotice keys={duplicateKeys} /> : null}

      {/* Conservation des données (RGPD-06) : on ne garde pas un client
          indéfiniment. Signalé, jamais supprimé d'office. */}
      {inactiveCount > 0 && statusFilter !== "Sans rendez-vous depuis 3 ans" ? (
        <div role="status" className="mb-4 flex flex-col gap-2 rounded-lg border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm text-animeo-dark sm:flex-row sm:items-center sm:justify-between">
          <span>{inactiveCount > 1 ? `${inactiveCount} clients n’ont eu aucun rendez-vous depuis plus de 3 ans.` : "Un client n’a eu aucun rendez-vous depuis plus de 3 ans."} S’ils ne reviendront pas, archivez-les ou supprimez-les.</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => changeStatusFilter("Sans rendez-vous depuis 3 ans")} className="shrink-0">
            Les afficher
          </Button>
        </div>
      ) : null}

      {confirmingDelete ? (
        <ConfirmModal
          title={selectedIds.size === 1 ? "Supprimer ce client ?" : `Supprimer ces ${selectedIds.size} clients ?`}
          message={selectedIds.size === 1
            ? `Supprimer définitivement cette fiche client et ses animaux ? ${CLIENT_ERASURE_EFFECTS} Cette action est irréversible.`
            : `Supprimer définitivement ces ${selectedIds.size} fiches clients et leurs animaux ? ${CLIENT_ERASURE_EFFECTS} Cette action est irréversible.`}
          confirmLabel="Supprimer"
          onConfirm={deleteSelected}
          onClose={() => setConfirmingDelete(false)}
        />
      ) : null}
      {archiveQuestion ? (
        <ConfirmModal title={selectedIds.size === 1 ? "Archiver ce client ?" : "Archiver ces clients ?"} message={archiveQuestion} confirmLabel="Archiver" destructive={false} onConfirm={archiveSelected} onClose={() => setArchiveQuestion(null)} />
      ) : null}

      {/* A14 : sur téléphone, la barre se pose au-dessus de la barre
          d'onglets, sur une ligne, et la liste gagne un dégagement en bas :
          elle ne recouvre plus ni l'en-tête ni les dernières fiches. */}
      {selectionMode && selectedIds.size > 0 ? (
        <SelectionBar narrow count={selectedIds.size} noun="client" onClear={() => setSelectedIds(new Set())} testId="clients-selection-bar">
          {/* Archiver : réversible, ouvert à tous. Supprimer : définitif, sur permission. */}
          {statusFilter === "Archivés" ? (
            <Button type="button" variant="secondary" onClick={restoreSelected} disabled={archiving}>
              {archiving ? "Restauration…" : "Restaurer"}
            </Button>
          ) : (
            <Button type="button" variant="secondary" onClick={askToArchiveSelected} disabled={archiving}>
              {archiving ? "Archivage…" : "Archiver"}
            </Button>
          )}
          {canDelete ? (
            <Button type="button" variant="danger" onClick={() => setConfirmingDelete(true)} disabled={deletingSelected} aria-label="Supprimer" icon={<Trash2 aria-hidden="true" className="h-4 w-4" />} className="max-md:px-3 handheld:min-w-11">
              <span className="max-md:hidden md:handheld:hidden">{deletingSelected ? "Suppression…" : "Supprimer"}</span>
            </Button>
          ) : null}
        </SelectionBar>
      ) : null}

      <section aria-labelledby="clients-count" className="overflow-hidden rounded-lg border border-animeo-border bg-white handheld:rounded-xl handheld:border-0">
        <div className="flex min-h-14 items-center justify-between gap-3 border-b border-animeo-border-soft px-4 py-2 handheld:hidden">
          <h2 id="clients-count" className="text-sm text-animeo-muted">
            {filtering ? (
              <><span className="font-semibold text-animeo-dark">{filteredClients.length}</span> sur {activeCount} client{activeCount > 1 ? "s" : ""}</>
            ) : (
              <><span className="font-semibold text-animeo-dark">{filteredClients.length}</span> client{filteredClients.length > 1 ? "s" : ""}</>
            )}
          </h2>
          {filteredClients.length > 0 || selectionMode ? (
            <Button type="button" variant="ghost" active={selectionMode} aria-pressed={selectionMode} onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))} className="shrink-0">
              {selectionMode ? "Terminé" : "Sélectionner"}
            </Button>
          ) : null}
        </div>

        {filteredClients.length > 0 ? (
          <>
            {/* Tableau à partir de lg ; en dessous, une liste à une colonne. */}
            <table className="hidden w-full table-fixed border-collapse text-left lg:table handheld:hidden!">
              <thead className="text-xs text-animeo-muted">
                <tr className="border-b border-animeo-border-soft">
                  {selectionMode ? (
                    <th className="w-12 px-4 py-2.5 font-medium">
                      <input
                        type="checkbox"
                        checked={filteredClients.length > 0 && filteredClients.every((client) => selectedIds.has(client.id))}
                        onChange={toggleAllVisible}
                        aria-label="Sélectionner tous les clients affichés"
                        className="h-4 w-4 accent-animeo-brand"
                      />
                    </th>
                  ) : null}
                  <th className="w-[24%] px-4 py-2.5 font-medium">Client</th>
                  <th className="px-4 py-2.5 font-medium">Animaux</th>
                  <th className="w-36 px-4 py-2.5 font-medium">Téléphone</th>
                  <th className="w-40 px-4 py-2.5 font-medium">Ville</th>
                  <th className="w-40 px-4 py-2.5 font-medium max-xl:hidden">Dernière séance</th>
                  <th className="w-10 py-2.5 pr-3"><span className="sr-only">Ouvrir</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-animeo-border-soft">
                {filteredClients.map((client) => (
                  <ClientTableRow
                    key={client.id}
                    client={client}
                    selectionMode={selectionMode}
                    selected={selectedIds.has(client.id)}
                    onToggleSelected={() => toggleSelected(client.id)}
                  />
                ))}
              </tbody>
            </table>

            <ul className="divide-y divide-animeo-border-soft lg:hidden handheld:block!">
              {filteredClients.map((client) => (
                <ClientListItem
                  key={client.id}
                  client={client}
                  openedId={openedId}
                  selectionMode={selectionMode}
                  selected={selectedIds.has(client.id)}
                  onToggleSelected={() => toggleSelected(client.id)}
                />
              ))}
            </ul>
          </>
        ) : (
          <div className="px-6 py-14 text-center">
            <Users aria-hidden="true" className="mx-auto h-8 w-8 text-animeo-subtle" />
            <h3 className="mt-3 font-semibold text-animeo-dark">Aucun client trouvé</h3>
            <p className="mt-1 text-sm text-animeo-muted">{filtering ? "Essayez un autre nom, animal ou numéro, ou retirez un filtre." : "Ajoutez votre premier client avec « Nouveau client »."}</p>
            {filtering ? null : (
              <div className="mt-4 hidden justify-center handheld:flex">
                <Button type="button" onClick={() => setCreatingClient(true)} icon={<Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.75} />}>Nouveau client</Button>
              </div>
            )}
          </div>
        )}
      </section>

      {keptDocumentCount > 0 ? (
        <div className="mt-4 flex justify-end">
          <Link href="/dashboard/clients/documents-conserves" className={`${buttonBaseClassName} ${buttonVariantClassName.secondary} ${buttonSizeClassName.md}`}>
            <FolderArchive aria-hidden="true" className="h-4 w-4" />
            Documents conservés
            <span className="rounded bg-animeo-bg px-1.5 text-xs font-medium tabular-nums text-animeo-muted">{keptDocumentCount}</span>
          </Link>
        </div>
      ) : null}

      {creatingClient ? (
        <NewClientModal onClose={() => setCreatingClient(false)} onCreated={openNewClient} />
      ) : null}

      {importingClients ? (
        <ClientImportModal onClose={() => setImportingClients(false)} onImported={() => router.refresh()} />
      ) : null}
      {/* Place de la barre de sélection posée en bas sur téléphone. */}
      {selectionMode && selectedIds.size > 0 ? <SelectionBarSpacer /> : null}
    </>
  );
}

/** Inactif ou archivé : dit à côté du nom. Un client actif n'a pas d'étiquette. */
function StatusTag({ client }: { client: Client }) {
  const label = client.archivedAt ? "Client archivé" : client.status === "Inactif" ? "Client inactif" : null;
  if (!label) return null;
  return <span className="ml-2 inline-flex shrink-0 rounded bg-animeo-bg px-1.5 py-0.5 text-xs font-medium text-animeo-muted">{label}</span>;
}

/**
 * Toute la ligne ouvre la fiche : un vrai lien sur le nom, étendu à la
 * ligne par un pseudo-élément (clic molette, Cmd+clic et clavier restent
 * ceux d'un lien). En mode sélection, un clic sur la ligne coche la case.
 */
function ClientTableRow({ client, selectionMode, selected, onToggleSelected }: { client: Client; selectionMode: boolean; selected: boolean; onToggleSelected: () => void }) {
  const name = `${client.firstName} ${client.lastName}`;
  return (
    <tr
      onClick={selectionMode ? onToggleSelected : undefined}
      className={`relative transition ${selectionMode ? "cursor-pointer" : ""} ${selected ? "bg-animeo-soft/55" : "hover:bg-animeo-bg/70"}`}
    >
      {selectionMode ? (
        <td className="px-4 py-3">
          <input type="checkbox" checked={selected} onChange={onToggleSelected} onClick={(event) => event.stopPropagation()} aria-label={`Sélectionner ${name}`} className="relative z-10 h-4 w-4 accent-animeo-brand" />
        </td>
      ) : null}
      <td className="px-4 py-3">
        <div className="flex min-w-0 items-center">
          {selectionMode ? (
            <span className="truncate font-medium text-animeo-dark">{name}</span>
          ) : (
            <Link href={`/dashboard/clients/${client.id}`} className="truncate font-medium text-animeo-dark outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline">{name}</Link>
          )}
          <StatusTag client={client} />
        </div>
        {client.email ? <p className="mt-0.5 truncate text-xs text-animeo-muted">{client.email}</p> : null}
      </td>
      <td className="px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <AnimalAvatarStack animals={client.animals} size={28} />
          <div className="min-w-0">
            <p className="truncate text-sm text-animeo-dark" title={animalNames(client)}>{animalNames(client)}</p>
            <p className="text-xs text-animeo-muted">{pluralizeAnimals(client.animals.length)}</p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-sm tabular-nums text-animeo-dark">{client.phone}</td>
      <td className="truncate px-4 py-3 text-sm text-animeo-dark">{client.city}</td>
      <td className="px-4 py-3 text-sm text-animeo-muted max-xl:hidden">{client.lastConsultation}</td>
      <td className="py-3 pr-3 text-animeo-subtle">
        <ChevronRight aria-hidden="true" className="h-4 w-4" />
      </td>
    </tr>
  );
}

/** Téléphone et tablette : une ligne par client, qui ouvre la fiche. */
function ClientListItem({ client, openedId, selectionMode, selected, onToggleSelected }: { client: Client; /** Fiche affichée à côté (tablette). */ openedId: string | null; selectionMode: boolean; selected: boolean; onToggleSelected: () => void }) {
  const name = `${client.firstName} ${client.lastName}`;
  const opened = client.id === openedId;
  // Au doigt, un seul animal : son espèce à côté de son nom.
  const only = client.animals.length === 1 ? client.animals[0] : null;
  return (
    <li
      onClick={selectionMode ? onToggleSelected : undefined}
      className={`relative flex items-center gap-3 px-4 py-3 handheld:min-h-[68px] handheld:active:bg-animeo-bg ${selectionMode ? "cursor-pointer" : ""} ${selected ? "bg-animeo-soft/55" : opened ? "bg-[var(--theme-sidebar-active-bg)]" : ""}`}
    >
      {selectionMode ? (
        <input type="checkbox" checked={selected} onChange={onToggleSelected} onClick={(event) => event.stopPropagation()} aria-label={`Sélectionner ${name}`} className="relative z-10 h-4 w-4 shrink-0 accent-animeo-brand" />
      ) : null}
      <AnimalAvatarStack animals={client.animals} size={36} className="handheld:hidden" />
      <span className="hidden shrink-0 handheld:flex"><SpeciesAvatar species={client.animals[0]?.species} name={client.animals[0]?.name} photo={client.animals[0]?.photo} size={44} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center">
          {selectionMode ? (
            <span className="truncate font-medium text-animeo-dark">{name}</span>
          ) : (
            // D'une fiche à l'autre sur tablette : le retour ramène à la liste, pas à chaque fiche.
            <Link href={`/dashboard/clients/${client.id}`} replace={openedId !== null} aria-current={opened ? "page" : undefined} className="truncate font-medium text-animeo-dark outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline">{name}</Link>
          )}
          <StatusTag client={client} />
        </div>
        <p className="truncate text-sm text-animeo-muted">{animalNames(client)}{only ? <span className="hidden handheld:inline">, {only.species.toLocaleLowerCase("fr-FR")}</span> : null}{client.city ? ` · ${client.city}` : ""}</p>
      </div>
      {selectionMode ? null : <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-subtle handheld:hidden" />}
    </li>
  );
}

/**
 * Les deux premiers animaux, l'un sur l'autre, dans une largeur fixe : les
 * noms des clients restent alignés d'une ligne à l'autre. Le nombre exact
 * est écrit à côté.
 */
function AnimalAvatarStack({ animals, size, className = "" }: { animals: Animal[]; size: number; className?: string }) {
  const visible = animals.slice(0, 2);
  return (
    <div className={`flex shrink-0 -space-x-2 ${className}`} style={{ width: size * 2 - 8 }}>
      {visible.length === 0 ? <SpeciesAvatar size={size} /> : visible.map((animal) => (
        <SpeciesAvatar key={animal.id} species={animal.species} name={animal.name} photo={animal.photo} size={size} className="border-2 border-animeo-surface" />
      ))}
    </div>
  );
}

function animalNames(client: Client) {
  return client.animals.map((animal) => animal.name).join(", ") || "Aucun animal";
}

/** « Doublons à vérifier » : les paires que ce praticien n'a pas écartées. */
function DuplicatesNotice({ keys }: { keys: string[] }) {
  const dismissed = useDismissedDuplicates();
  const count = keys.filter((key) => !dismissed.has(key)).length;
  if (count === 0) return null;
  return (
    <div role="status" data-testid="duplicates-notice" className="mb-4 flex flex-col gap-2 rounded-lg border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm text-animeo-dark sm:flex-row sm:items-center sm:justify-between">
      <span>{count > 1 ? `${count} paires de fiches semblent être le même client.` : "Deux fiches semblent être le même client."}</span>
      <Link href="/dashboard/clients/doublons" className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-sm font-semibold text-animeo-dark hover:bg-animeo-soft">
        Les vérifier
      </Link>
    </div>
  );
}
