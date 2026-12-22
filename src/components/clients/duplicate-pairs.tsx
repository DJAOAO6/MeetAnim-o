"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { ChevronLeft, UsersRound } from "lucide-react";
import { MergeClientsModal } from "@/components/clients/merge-clients-modal";
import { HandheldBackBar } from "@/components/layout/handheld-back-bar";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { mergePreviewAction, type MergeSide } from "@/lib/clients-actions";
import { notify } from "@/lib/notify";
import { pluralizeAnimals } from "@/lib/format";
import type { DuplicatePairView, DuplicateSide } from "@/lib/clients";

const reasonLabel: Record<DuplicatePairView["reason"], string> = {
  email: "Même e-mail",
  phone: "Même téléphone et même nom",
  name: "Nom presque identique",
};

/**
 * Paires écartées (« Ce sont deux clients différents ») : gardées sur cet
 * appareil, sans toucher à la base. Une paire écartée ne revient plus ici
 * ni dans le compte de la page Clients.
 */
export const DISMISSED_DUPLICATES_KEY = "animeo-dismissed-duplicates-v1";
const listeners = new Set<() => void>();

function readDismissed(): string {
  try {
    return window.localStorage.getItem(DISMISSED_DUPLICATES_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

export function useDismissedDuplicates(): Set<string> {
  const raw = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    readDismissed,
    () => "[]",
  );
  try {
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function dismiss(key: string) {
  const next = new Set(JSON.parse(readDismissed()) as string[]);
  next.add(key);
  try {
    window.localStorage.setItem(DISMISSED_DUPLICATES_KEY, JSON.stringify([...next]));
  } catch {
    // Stockage refusé : la paire reste affichée.
  }
  for (const listener of listeners) listener();
}

export function DuplicatePairs({ pairs }: { pairs: DuplicatePairView[] }) {
  const router = useRouter();
  const dismissed = useDismissedDuplicates();
  const [merged, setMerged] = useState<Set<string>>(new Set());
  const [merging, setMerging] = useState<{ client: DuplicateSide; sides: [MergeSide, MergeSide] } | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const visible = pairs.filter((pair) => !dismissed.has(pair.key) && !merged.has(pair.first.id) && !merged.has(pair.second.id));

  async function openMerge(pair: DuplicatePairView) {
    setLoading(pair.key);
    const preview = await mergePreviewAction(pair.first.id, pair.second.id).catch(() => ({ ok: false as const, error: "Les fiches n’ont pas pu être lues. Réessayez." }));
    setLoading(null);
    if (!preview.ok) {
      notify.error(preview.error);
      return;
    }
    setMerging({ client: pair.first, sides: preview.sides });
  }

  return (
    <>
      <HandheldBackBar title="Doublons à vérifier" href="/dashboard/clients" backLabel="Retour aux clients" />
      <div className="contents handheld:[&_h1]:hidden handheld:[&>a]:hidden handheld:[&>header]:mb-3">
      <Link href="/dashboard/clients" className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-animeo-muted transition hover:text-animeo-dark sm:min-h-0">
        <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        Clients
      </Link>
      <PageHeader title="Doublons à vérifier" description="Des fiches qui semblent être le même client. Fusionnez-les, ou écartez la paire si ce sont deux personnes." />
      </div>

      <section aria-label="Doublons à vérifier" className="space-y-3">
        {visible.length === 0 ? (
          <div className="rounded-lg border border-animeo-border bg-animeo-surface px-6 py-14 text-center">
            <UsersRound aria-hidden="true" className="mx-auto h-8 w-8 text-animeo-subtle" />
            <p className="mt-3 font-semibold text-animeo-dark">Aucun doublon à vérifier</p>
            <p className="mt-1 text-sm text-animeo-muted">Chaque client n’a qu’une fiche.</p>
          </div>
        ) : visible.map((pair) => (
          <article key={pair.key} data-testid="duplicate-pair" aria-label={`${pair.first.name} et ${pair.second.name}`} className="rounded-lg border border-animeo-border bg-animeo-surface p-4">
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${pair.level === "certain" ? "bg-animeo-danger-soft text-animeo-danger" : "bg-animeo-warning-soft text-animeo-dark"}`}>
                {pair.level === "certain" ? "Certain" : "Probable"}
              </span>
              <span className="font-semibold text-animeo-dark">{reasonLabel[pair.reason]}</span>
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <SideCard side={pair.first} />
              <SideCard side={pair.second} />
            </div>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => { dismiss(pair.key); notify.info("Paire écartée sur cet appareil"); }}>
                Ce sont deux clients différents
              </Button>
              <Button type="button" size="sm" disabled={loading === pair.key} onClick={() => void openMerge(pair)}>
                {loading === pair.key ? "Ouverture…" : "Fusionner"}
              </Button>
            </div>
          </article>
        ))}
      </section>

      {merging ? (
        <MergeClientsModal
          client={{ id: merging.client.id, firstName: "", lastName: merging.client.name, email: "", phone: "", city: "" }}
          initialSides={merging.sides}
          onClose={() => setMerging(null)}
          onMerged={() => {
            setMerged((current) => new Set([...current, ...merging.sides.map((side) => side.id)]));
            setMerging(null);
            notify.success("Fiches fusionnées");
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

function SideCard({ side }: { side: DuplicateSide }) {
  return (
    <div className="min-w-0 rounded-lg border border-animeo-border-soft bg-animeo-bg px-3 py-2 text-sm [overflow-wrap:anywhere]">
      <Link href={`/dashboard/clients/${side.id}`} className="font-semibold text-animeo-dark underline-offset-4 hover:underline">{side.name}</Link>
      {side.archived ? <span className="text-animeo-muted"> · archivée</span> : null}
      <p className="text-animeo-muted">{[side.email, side.phone, side.city].filter(Boolean).join(" · ") || "Aucune coordonnée"}</p>
      <p className="text-animeo-muted">{side.animals.length > 0 ? `${pluralizeAnimals(side.animals.length)} : ${side.animals.join(", ")}` : "Aucun animal"} · {side.appointments} rendez-vous</p>
    </div>
  );
}
