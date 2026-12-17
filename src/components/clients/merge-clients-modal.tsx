"use client";

import { useRef, useState } from "react";
import { useSimilarClients } from "@/components/clients/similar-clients-notice";
import { inputClassName } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { mergeClientsAction, mergePreviewAction, searchClientsAndAnimalsAction, type MergeSide } from "@/lib/clients-actions";
import { pluralizeAnimals } from "@/lib/format";
import type { Client } from "@/data/clients";

type Candidate = { id: string; name: string; detail: string };

const reasonLabel = { email: "même e-mail", phone: "même téléphone", name: "même nom" } as const;

/**
 * « Fusionner avec une autre fiche » (chantier 6) : le praticien juge que
 * deux fiches sont le même client. Deux étapes : choisir l'autre fiche
 * (les doublons probables d'abord, sinon une recherche), puis celle à garder.
 */
export function MergeClientsModal({ client, initialSides, onClose, onMerged }: {
  client: Pick<Client, "id" | "firstName" | "lastName" | "email" | "phone" | "city">;
  /** Paire déjà choisie (liste « Doublons à vérifier ») : on passe directement au choix de la fiche gardée. */
  initialSides?: [MergeSide, MergeSide];
  onClose: () => void;
  onMerged: (keptId: string) => void;
}) {
  const identity = initialSides ? { firstName: "", lastName: "", email: "", phone: "", city: "" } : { firstName: client.firstName, lastName: client.lastName, email: client.email, phone: client.phone, city: client.city };
  const similar = useSimilarClients(identity, client.id);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Candidate[] | null>(null);
  const [sides, setSides] = useState<[MergeSide, MergeSide] | null>(initialSides ?? null);
  const [keptId, setKeptId] = useState(client.id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const searchTimer = useRef<number | undefined>(undefined);

  function search(value: string) {
    setQuery(value);
    window.clearTimeout(searchTimer.current);
    if (value.trim().length < 2) {
      setResults(null);
      return;
    }
    searchTimer.current = window.setTimeout(() => {
      void searchClientsAndAnimalsAction(value).then((found) => {
        const byId = new Map<string, Candidate>();
        for (const person of found.clients) {
          if (person.id !== client.id) byId.set(person.id, { id: person.id, name: `${person.firstName} ${person.lastName}`.trim(), detail: person.city });
        }
        for (const animal of found.animals) {
          if (animal.clientId !== client.id && !byId.has(animal.clientId)) byId.set(animal.clientId, { id: animal.clientId, name: animal.ownerName, detail: `${animal.name}${animal.city ? ` · ${animal.city}` : ""}` });
        }
        setResults([...byId.values()].slice(0, 8));
      }).catch(() => setResults([]));
    }, 300);
  }

  async function choose(otherId: string) {
    setBusy(true);
    setError(null);
    const preview = await mergePreviewAction(client.id, otherId).catch(() => ({ ok: false as const, error: "La fiche n’a pas pu être lue. Réessayez." }));
    setBusy(false);
    if (!preview.ok) {
      setError(preview.error);
      return;
    }
    setKeptId(client.id);
    setSides(preview.sides);
  }

  async function merge() {
    if (!sides) return;
    const removed = sides.find((side) => side.id !== keptId)!;
    setBusy(true);
    setError(null);
    const result = await mergeClientsAction(keptId, removed.id).catch(() => ({ ok: false as const, error: "La fusion n’a pas abouti. Vérifiez la connexion et réessayez." }));
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onMerged(result.keptId);
  }

  const suggestions: Candidate[] = similar.map((match) => ({
    id: match.id,
    name: match.name,
    detail: [match.city, reasonLabel[match.reason], match.archived ? "fiche archivée" : ""].filter(Boolean).join(" · "),
  }));
  const kept = sides?.find((side) => side.id === keptId);
  const removed = sides?.find((side) => side.id !== keptId);

  return (
    <Modal
      title="Fusionner deux fiches"
      description={initialSides ? "Le même client enregistré deux fois" : `Le même client enregistré deux fois : ${client.firstName} ${client.lastName}`.trim()}
      onClose={onClose}
      footer={sides ? (
        <>
          <Button type="button" variant="secondary" data-cancel onClick={initialSides ? onClose : () => { setSides(null); setError(null); }} disabled={busy}>{initialSides ? "Annuler" : "Retour"}</Button>
          <Button type="button" onClick={() => void merge()} disabled={busy}>{busy ? "Fusion…" : "Fusionner les fiches"}</Button>
        </>
      ) : (
        <Button type="button" variant="secondary" data-cancel onClick={onClose}>Annuler</Button>
      )}
    >
      <div className="space-y-5">
        {error ? <p role="alert" className="rounded-xl bg-animeo-danger-soft px-4 py-3 text-sm font-bold text-animeo-danger">{error}</p> : null}

        {!sides ? (
          <>
            {suggestions.length > 0 ? (
              <section aria-labelledby="merge-suggestions">
                <h3 id="merge-suggestions" className="text-sm font-bold text-animeo-dark">Fiches qui lui ressemblent</h3>
                <CandidateList candidates={suggestions} disabled={busy} onChoose={(id) => void choose(id)} />
              </section>
            ) : null}
            <section aria-labelledby="merge-search">
              <h3 id="merge-search" className="text-sm font-bold text-animeo-dark">{suggestions.length > 0 ? "Ou chercher une autre fiche" : "Chercher l’autre fiche"}</h3>
              <input
                type="search"
                value={query}
                onChange={(event) => search(event.target.value)}
                placeholder="Nom du client ou de l’animal"
                aria-label="Chercher l’autre fiche"
                className={`${inputClassName} mt-2`}
              />
              {results ? (results.length > 0
                ? <CandidateList candidates={results} disabled={busy} onChoose={(id) => void choose(id)} />
                : <p className="mt-2 text-sm text-animeo-muted">Aucune fiche trouvée.</p>) : null}
            </section>
          </>
        ) : (
          <>
            <fieldset>
              <legend className="text-sm font-bold text-animeo-dark">Quelle fiche garder ?</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {sides.map((side) => (
                  <label key={side.id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-animeo ${side.id === keptId ? "border-animeo bg-animeo-soft ring-1 ring-animeo" : "border-animeo-border bg-animeo-surface"}`}>
                    <input type="radio" name="kept" value={side.id} checked={side.id === keptId} onChange={() => setKeptId(side.id)} className="mt-1 h-4 w-4 accent-[var(--theme-brand)]" />
                    <span className="min-w-0 space-y-0.5 [overflow-wrap:anywhere]">
                      <span className="block font-semibold text-animeo-dark">{side.name}{!initialSides && side.id === client.id ? " (cette fiche)" : ""}</span>
                      <span className="block text-animeo-muted">{[side.email, side.phone, side.city].filter(Boolean).join(" · ") || "Aucune coordonnée"}</span>
                      <span className="block text-animeo-muted">
                        {side.animals.length > 0 ? `${pluralizeAnimals(side.animals.length)} : ${side.animals.join(", ")}` : "Aucun animal"}
                      </span>
                      <span className="block text-animeo-muted">
                        {side.appointments} rendez-vous · {side.documents} document{side.documents > 1 ? "s" : ""}
                        {side.archived ? " · archivée" : ""}
                      </span>
                      <span className="block text-xs text-animeo-subtle">Créée le {new Date(side.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {kept && removed ? (
              <div className="rounded-xl border border-animeo-border bg-animeo-surface-alt px-4 py-3 text-sm text-animeo-dark" data-testid="merge-summary">
                <p className="font-semibold">La fiche {removed.name} sera supprimée, rien de son contenu ne se perd :</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  <li>ses rendez-vous, animaux, comptes rendus, documents et relances passent sur la fiche {kept.name} ;</li>
                  <li>un animal présent sur les deux fiches, même nom et même espèce, n’en fait plus qu’un ;</li>
                  <li>les coordonnées manquantes de la fiche gardée sont complétées, les autres ne changent pas.</li>
                </ul>
              </div>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}

function CandidateList({ candidates, disabled, onChoose }: { candidates: Candidate[]; disabled: boolean; onChoose: (id: string) => void }) {
  return (
    <ul className="mt-2 divide-y divide-animeo-border rounded-xl border border-animeo-border">
      {candidates.map((candidate) => (
        <li key={candidate.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2 text-sm">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="font-semibold text-animeo-dark">{candidate.name}</span>
            {candidate.detail ? <span className="text-animeo-muted"> · {candidate.detail}</span> : null}
          </span>
          <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={() => onChoose(candidate.id)} aria-label={`Choisir ${candidate.name}`}>Choisir</Button>
        </li>
      ))}
    </ul>
  );
}
