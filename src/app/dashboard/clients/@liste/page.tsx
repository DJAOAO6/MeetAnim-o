import { ClientsList } from "@/components/clients/clients-list";
import { ClientsPane } from "@/components/clients/clients-split";
import { getClientsListData } from "@/lib/clients-list-data";

type ClientsPageProps = {
  searchParams: Promise<{ q?: string; nouveau?: string }>;
};

export default async function ClientsListPage({ searchParams }: ClientsPageProps) {
  const [data, { q, nouveau }] = await Promise.all([getClientsListData(), searchParams]);
  // ?nouveau=1 : arrivée depuis « Ajouter un client » (carte vide).
  return (
    <ClientsPane>
      <ClientsList {...data} initialQuery={q ?? ""} initialCreating={nouveau === "1"} />
    </ClientsPane>
  );
}
