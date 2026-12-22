"use client";

import { useEffect, useState, type ReactNode } from "react";
import { UsersRound } from "lucide-react";
import { ClientsList } from "@/components/clients/clients-list";
import { useOpenedClientId } from "@/components/clients/use-opened-client";
import { useTablet } from "@/components/ui/use-handheld";
import { loadClientsListAction } from "@/lib/clients-list-actions";

/** Deux colonnes sur tablette au doigt ; ailleurs, l'enveloppe n'existe pas pour la mise en page. */
export function ClientsSplit({ list, children }: { list: ReactNode; children: ReactNode }) {
  const split = useOpenedClientId() !== undefined;
  return (
    <div className={`contents ${split ? "md:handheld:grid md:handheld:grid-cols-[minmax(0,17.5rem)_minmax(0,1fr)] md:handheld:gap-x-5 lg:handheld:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:handheld:gap-x-8" : ""}`}>
      {list}
      <div className={`contents ${split ? "md:handheld:block md:handheld:min-w-0" : ""}`}>{children}</div>
    </div>
  );
}

const columnClassName = "md:handheld:sticky md:handheld:top-0 md:handheld:block md:handheld:h-dvh md:handheld:min-w-0 md:handheld:overflow-y-auto md:handheld:overscroll-contain md:handheld:border-r md:handheld:border-animeo-border-soft md:handheld:pb-28 md:handheld:pr-4 md:handheld:[scrollbar-width:none]";

/** La liste : seule sur sa page, en colonne à côté d'une fiche sur tablette, absente sinon. */
export function ClientsPane({ children }: { children: ReactNode }) {
  const opened = useOpenedClientId();
  const tablet = useTablet();
  if (opened === undefined || (opened !== null && !tablet)) return null;
  return <div data-testid="clients-pane" className={`contents ${columnClassName}`}>{children}</div>;
}

/** Arrivée directe sur une fiche : la colonne ne lit la liste que sur tablette. */
export function ClientsPaneOnDemand({ stamp }: { stamp: string }) {
  const opened = useOpenedClientId();
  const tablet = useTablet();
  const wanted = tablet && Boolean(opened);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadClientsListAction>> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!wanted) return;
    let current = true;
    loadClientsListAction().then(
      (loaded) => { if (current) { setData(loaded); setFailed(false); } },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [wanted, stamp]);

  if (!opened) return null;
  return (
    // La place est gardée dès le rendu du serveur : la fiche ne saute pas.
    <div data-testid="clients-pane" className={`hidden ${columnClassName}`} aria-busy={!data && !failed}>
      {data && wanted ? <ClientsList {...data} /> : failed ? (
        <p role="alert" className="pt-6 text-sm text-animeo-muted">La liste n’a pas pu être chargée. Vérifiez la connexion, puis rechargez la page.</p>
      ) : (
        <div aria-hidden="true" className="pt-32">
          {Array.from({ length: 8 }, (_, index) => <div key={index} className="mb-px h-[68px] animate-pulse bg-animeo-surface first:rounded-t-xl last:rounded-b-xl motion-reduce:animate-none" />)}
        </div>
      )}
    </div>
  );
}

/** Tablette, aucune fiche choisie. */
export function ClientsEmptyDetail() {
  return (
    <div className="hidden min-h-dvh flex-col items-center justify-center gap-3 px-8 text-center md:handheld:flex" data-testid="clients-empty-detail">
      <UsersRound aria-hidden="true" className="h-8 w-8 text-animeo-subtle" strokeWidth={1.75} />
      <p className="max-w-[26ch] text-base text-animeo-muted">Choisissez un client dans la liste pour ouvrir sa fiche ici.</p>
    </div>
  );
}
