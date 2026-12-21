"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { ChevronLeft, Plus, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { startAssistanceAction } from "@/lib/platform/assistance-actions";
import { roleLabels } from "@/data/admin";
import { ModulesEditor } from "@/components/platform/modules-editor";
import { OrganizationStatusControls } from "@/components/platform/organization-status-controls";
import { VerificationReview, type PlatformVerificationView } from "@/components/platform/verification-review";
import { Button } from "@/components/ui/button";
import { deNom } from "@/lib/format";

export type PlatformAccountView = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "ADMIN" | "PRACTITIONER" | "SECRETARY";
  active: boolean;
  platformAdmin: boolean;
  lastLoginAt: string | null;
};

export type PlatformOrganizationView = {
  id: string;
  name: string;
  createdAt: string;
  onboarded: boolean;
  suspendedAt: string | null;
  suspendedReason: string | null;
  deletionScheduledFor: string | null;
  modules: string[];
  slug: string | null;
  verification: PlatformVerificationView;
  counts: { clients: number; appointments: number };
  accounts: PlatformAccountView[];
};

export type PlatformAssistanceView = {
  id: string;
  action: "ASSISTANCE_STARTED" | "ASSISTANCE_ENDED";
  createdAt: string;
  organizationName: string | null;
  assistedName: string | null;
  impersonatorName: string | null;
  reason: string;
};

const dateFormatter = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const longDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });

type Filter = "all" | "active" | "verify" | "suspended";
type Selection = { kind: "space"; id: string } | { kind: "invitations" } | { kind: "assistances" };

function needsVerification(organization: PlatformOrganizationView): boolean {
  return organization.verification.status === "PENDING";
}

function statusOf(organization: PlatformOrganizationView): { label: string; tone: "positive" | "warning" | "danger" } {
  if (organization.deletionScheduledFor) return { label: `Suppression le ${longDate.format(new Date(organization.deletionScheduledFor))}`, tone: "danger" };
  if (organization.suspendedAt) return { label: `Suspendu depuis le ${longDate.format(new Date(organization.suspendedAt))}`, tone: "warning" };
  return { label: "Actif", tone: "positive" };
}

const toneClassName = {
  positive: "bg-animeo-positive-soft text-animeo-positive",
  warning: "bg-animeo-warning-soft text-animeo-warning",
  danger: "bg-animeo-danger-soft text-animeo-danger",
  neutral: "bg-animeo-bg text-animeo-muted",
} as const;

function Pill({ children, tone }: { children: string; tone: keyof typeof toneClassName }) {
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${toneClassName[tone]}`}>{children}</span>;
}

function bookingPath(organization: PlatformOrganizationView): string | null {
  return organization.slug && organization.onboarded && organization.verification.status !== "PENDING" && organization.verification.status !== "REJECTED" ? `/reserver/${organization.slug}` : null;
}

/**
 * Super-administration (refonte A31, maquette validée le 2026-12-08) :
 * chercher et filtrer les espaces, puis l'espace choisi en blocs séparés —
 * vérification du numéro, modules, comptes et assistance, et la zone de
 * danger tout en bas. Les confirmations de suspension et de suppression ne
 * changent pas. Ce qui est affiché se limite à ce qu'il faut pour choisir :
 * le contenu d'un espace ne s'ouvre qu'en l'assistant, motif à l'appui.
 *
 * Sur téléphone, la liste d'abord ; un espace s'ouvre à la place, avec
 * « ‹ Espaces » pour revenir.
 */
export function PlatformView({ organizations, assistances, ownOrganizationId, invitationCount, invitationsPanel, header }: {
  organizations: PlatformOrganizationView[];
  assistances: PlatformAssistanceView[];
  ownOrganizationId: string | null;
  invitationCount: number;
  /** Formulaire d'invitation et invitations en cours (sa propre fenêtre de confirmation). */
  invitationsPanel: ReactNode;
  /** Titre de la page et boutons de session, à gauche des actions de la vue. */
  header: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selection, setSelection] = useState<Selection | null>(organizations[0] ? { kind: "space", id: organizations[0].id } : null);
  // Téléphone : la liste, ou le détail choisi.
  const [phoneDetail, setPhoneDetail] = useState(false);

  const counts = useMemo(() => ({
    all: organizations.length,
    active: organizations.filter((organization) => !organization.suspendedAt && !organization.deletionScheduledFor).length,
    verify: organizations.filter(needsVerification).length,
    suspended: organizations.filter((organization) => Boolean(organization.suspendedAt)).length,
  }), [organizations]);

  const visible = useMemo(() => {
    const words = query.trim().toLocaleLowerCase("fr-FR");
    return organizations.filter((organization) => {
      const matchesFilter = filter === "all"
        || (filter === "active" && !organization.suspendedAt && !organization.deletionScheduledFor)
        || (filter === "verify" && needsVerification(organization))
        || (filter === "suspended" && Boolean(organization.suspendedAt));
      if (!matchesFilter) return false;
      if (!words) return true;
      const haystack = [organization.name, organization.slug ?? "", ...organization.accounts.flatMap((account) => [account.email, `${account.firstName} ${account.lastName}`])]
        .join(" ").toLocaleLowerCase("fr-FR");
      return haystack.includes(words);
    });
  }, [organizations, filter, query]);

  const selected = selection?.kind === "space" ? organizations.find((organization) => organization.id === selection.id) ?? null : null;

  function choose(next: Selection) {
    setSelection(next);
    setPhoneDetail(true);
  }

  const chips: Array<{ value: Filter; label: string }> = [
    { value: "all", label: `Tous · ${counts.all}` },
    { value: "active", label: `Actifs · ${counts.active}` },
    { value: "verify", label: `À vérifier · ${counts.verify}` },
    { value: "suspended", label: `Suspendus · ${counts.suspended}` },
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">{header}</div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" active={selection?.kind === "assistances"} onClick={() => choose({ kind: "assistances" })}>Dernières assistances</Button>
          <Button type="button" active={selection?.kind === "invitations"} onClick={() => choose({ kind: "invitations" })} icon={<Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.75} />}>
            Inviter un professionnel
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[22rem_1fr]">
        <Card className={`overflow-hidden p-0 ${phoneDetail ? "max-lg:hidden" : ""}`}>
          <div className="space-y-3 p-4">
            <label className="relative block">
              <span className="sr-only">Rechercher un espace</span>
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-animeo-muted" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Nom, page ou e-mail"
                className="h-10 w-full rounded-md border border-animeo-border-strong bg-animeo-surface pr-3 pl-9 text-sm text-animeo-dark outline-none focus:border-animeo"
              />
            </label>
            <div role="group" aria-label="Filtrer les espaces" className="flex flex-wrap gap-1.5">
              {chips.map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={filter === chip.value}
                  onClick={() => setFilter(chip.value)}
                  className={`h-8 rounded-full px-3 text-xs font-medium transition ${filter === chip.value ? "bg-animeo-soft text-animeo-dark" : "bg-animeo-bg text-animeo-text hover:bg-animeo-border-soft"}`}
                >
                  {chip.label}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={selection?.kind === "invitations"}
                onClick={() => choose({ kind: "invitations" })}
                className={`h-8 rounded-full px-3 text-xs font-medium transition ${selection?.kind === "invitations" ? "bg-animeo-soft text-animeo-dark" : "bg-animeo-bg text-animeo-text hover:bg-animeo-border-soft"}`}
              >
                Invitations · {invitationCount}
              </button>
            </div>
          </div>
          {visible.length === 0 ? (
            <p className="border-t border-animeo-border-soft px-4 py-6 text-center text-sm text-animeo-muted">Aucun espace ne correspond.</p>
          ) : (
            <ul aria-label="Espaces professionnels" className="divide-y divide-animeo-border-soft border-t border-animeo-border-soft">
              {visible.map((organization) => {
                const status = statusOf(organization);
                const current = selected?.id === organization.id;
                return (
                  <li key={organization.id}>
                    <button
                      type="button"
                      aria-current={current ? "true" : undefined}
                      onClick={() => choose({ kind: "space", id: organization.id })}
                      className={`block w-full px-4 py-3 text-left transition hover:bg-animeo-bg ${current ? "bg-animeo-soft/50 shadow-[inset_3px_0_var(--theme-primary)]" : ""}`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-animeo-dark">{organization.name}</span>
                        <Pill tone={status.tone}>{status.tone === "positive" ? "Actif" : status.tone === "warning" ? "Suspendu" : "Suppression prévue"}</Pill>
                      </span>
                      <span className="block truncate text-xs text-animeo-muted">
                        {bookingPath(organization) ?? "Pas encore de page publique"} · {organization.counts.clients} client{organization.counts.clients > 1 ? "s" : ""}
                      </span>
                      {needsVerification(organization) || !organization.onboarded ? (
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          {needsVerification(organization) ? <Pill tone="warning">Numéro à vérifier</Pill> : null}
                          {organization.onboarded ? null : <Pill tone="neutral">Configuration en cours</Pill>}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className={`min-w-0 space-y-4 ${phoneDetail ? "" : "max-lg:hidden"}`}>
          <button type="button" onClick={() => setPhoneDetail(false)} className="flex items-center gap-1 text-sm font-semibold text-animeo-dark lg:hidden">
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />Espaces
          </button>
          {selection?.kind === "invitations" ? invitationsPanel : null}
          {selection?.kind === "assistances" ? <AssistancesCard assistances={assistances} /> : null}
          {selected ? <SpaceDetail key={selected.id} organization={selected} ownSpace={selected.id === ownOrganizationId} /> : null}
          {!selection ? <Card className="p-6 text-sm text-animeo-muted">Aucun espace professionnel pour l’instant.</Card> : null}
        </div>
      </div>
    </>
  );
}

function SpaceDetail({ organization, ownSpace }: { organization: PlatformOrganizationView; ownSpace: boolean }) {
  const status = statusOf(organization);
  const path = bookingPath(organization);
  return (
    <section role="region" aria-labelledby={`espace-${organization.id}`} className="space-y-4">
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={`espace-${organization.id}`} className="text-lg font-semibold text-animeo-dark">{organization.name}</h2>
            <p className="text-sm text-animeo-muted">
              {path ? `${path} · ` : ""}
              {organization.counts.clients} client{organization.counts.clients > 1 ? "s" : ""} · {organization.counts.appointments} rendez-vous · créé le {dateFormatter.format(new Date(organization.createdAt))}
            </p>
          </div>
          <span className="flex flex-wrap gap-1.5">
            {organization.onboarded ? null : <Pill tone="neutral">Configuration en cours</Pill>}
            {needsVerification(organization) ? <Pill tone="warning">À vérifier</Pill> : null}
            <Pill tone={status.tone}>{status.label}</Pill>
          </span>
        </div>
        {organization.suspendedAt && organization.suspendedReason ? <p className="mt-2 text-xs text-animeo-muted">Motif de la suspension : « {organization.suspendedReason} »</p> : null}
      </Card>

      <VerificationReview organizationId={organization.id} organizationName={organization.name} verification={organization.verification} />

      <ModulesEditor organizationId={organization.id} organizationName={organization.name} initialModules={organization.modules} />

      <Card className="overflow-hidden p-0">
        <div className="px-5 pt-4 pb-2 sm:px-6">
          <h3 className="text-base font-semibold text-animeo-dark">Comptes et assistance</h3>
          <p className="text-xs text-animeo-muted">Assister ouvre l’espace au nom du compte ; le motif et chaque action sont inscrits au journal de l’espace.</p>
        </div>
        {organization.accounts.length === 0 ? (
          <p className="px-5 pb-4 text-sm text-animeo-muted sm:px-6">Aucun compte dans cet espace.</p>
        ) : (
          <ul aria-label={`Comptes ${deNom(organization.name)}`} className="divide-y divide-animeo-border-soft border-t border-animeo-border-soft px-5 sm:px-6">
            {organization.accounts.map((account) => <AccountRow key={account.id} account={account} />)}
          </ul>
        )}
      </Card>

      <OrganizationStatusControls
        organizationId={organization.id}
        organizationName={organization.name}
        suspendedAt={organization.suspendedAt}
        deletionScheduledFor={organization.deletionScheduledFor}
        ownSpace={ownSpace}
      />
    </section>
  );
}

function AssistancesCard({ assistances }: { assistances: PlatformAssistanceView[] }) {
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-lg font-semibold text-animeo-dark">Dernières assistances</h2>
      <p className="mt-1 text-sm text-animeo-muted">Chaque ouverture et chaque fin est aussi inscrite au journal de l’espace concerné.</p>
      {assistances.length === 0 ? (
        <p className="mt-4 text-sm text-animeo-muted">Aucune assistance pour l’instant.</p>
      ) : (
        <ul className="mt-4 divide-y divide-animeo-border-soft">
          {assistances.map((entry) => (
            <li key={entry.id} className="py-3 text-sm">
              <p className="font-semibold text-animeo-dark">
                {entry.action === "ASSISTANCE_STARTED" ? "Ouverte" : "Terminée"} · {entry.organizationName ?? "—"} · {entry.assistedName ?? "—"}
              </p>
              <p className="text-animeo-muted">
                {dateFormatter.format(new Date(entry.createdAt))} par {entry.impersonatorName ?? "—"}
                {entry.reason ? ` — « ${entry.reason} »` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function AccountRow({ account }: { account: PlatformAccountView }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const reasonId = `assistance-reason-${account.id}`;
  const canAssist = account.active && !account.platformAdmin;

  function submit() {
    setError(null);
    startTransition(async () => {
      // En cas de succès, l'action redirige vers l'espace du professionnel ;
      // on ne revient ici qu'avec un refus.
      const result = await startAssistanceAction(account.id, reason);
      if (result && !result.ok) setError(result.error);
    });
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-animeo-dark">
            {account.firstName} {account.lastName}
            <span className="ml-2 text-xs font-extrabold text-animeo-muted">{roleLabels[account.role]}{account.platformAdmin ? " · plateforme" : ""}{account.active ? "" : " · désactivé"}</span>
          </p>
          <p className="truncate text-sm text-animeo-muted">
            {account.email} · {account.lastLoginAt ? `dernière connexion le ${dateFormatter.format(new Date(account.lastLoginAt))}` : "jamais connecté"}
          </p>
        </div>
        {canAssist ? (
          <Button type="button" variant="secondary" onClick={() => setOpen((current) => !current)} aria-expanded={open}>
          {open ? "Annuler" : "Assister"}
        </Button>
        ) : null}
      </div>

      {open ? (
        <div className="anim-fold mt-3 rounded-2xl border border-animeo-border-soft bg-animeo-bg p-4">
          <label htmlFor={reasonId} className="mb-1 block text-xs font-medium text-animeo-muted">
            Motif de l’assistance
          </label>
          <textarea
            id={reasonId}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Ex. : demande par téléphone du 23/09, rendez-vous qui ne s’affichent plus"
            className="w-full rounded-md border border-animeo-border bg-white px-3 py-2 text-sm text-animeo-dark outline-none focus:border-animeo"
          />
          <p className="mt-2 text-xs text-animeo-muted">
            Vous agirez dans l’espace de {account.firstName} pendant 30 minutes au plus. Le motif et chacune de vos actions seront inscrits au journal de son espace.
          </p>
          {error ? <p role="alert" className="mt-2 text-sm font-bold text-animeo-danger">{error}</p> : null}
          <Button type="button" onClick={submit} disabled={pending} className="mt-3">
            {pending ? "Ouverture…" : `Ouvrir l’assistance ${deNom(account.firstName)}`}
          </Button>
        </div>
      ) : null}
    </li>
  );
}
