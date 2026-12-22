"use client";

import { useActionState, useState, useTransition } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { Toggle } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { SidePanel } from "@/components/ui/side-panel";
import {
  createUser,
  deleteUserAction,
  setUserActive,
  setUserPermissions,
  setUserRole,
  setUserTwoFactor,
  updateUserProfileAction,
  type CreateUserState,
} from "@/lib/admin/actions";
import { permissionKeys, permissionLabels, type PermissionKey } from "@/lib/auth/permissions";
import { roleLabels, type AdminUser } from "@/data/admin";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { hasModule, moduleClosedMessage } from "@/lib/modules";
import { notify } from "@/lib/notify";
import { deNom } from "@/lib/format";

const inputClassName = "h-11 w-full rounded-md border border-animeo-border-strong bg-animeo-surface px-3 text-sm text-animeo-dark outline-none transition focus:border-animeo";

/** Ce qu'une permission ouvre, sous son nom dans le panneau. */
const permissionNotes: Record<PermissionKey, string> = {
  VIEW_FINANCES: "Chiffre d’affaires de l’accueil et page Statistiques.",
  DELETE_CLIENTS: "Sans elle, une fiche peut seulement être archivée.",
  MANAGE_PUBLIC_SETTINGS: "Mon cabinet, page de réservation, personnalisation.",
  MANAGE_DOCUMENTS: "Factures et comptes rendus joints aux fiches.",
};

const roleNotes: Record<AdminUser["role"], string> = {
  ADMIN: "Tout l’espace, y compris l’administration, les finances et les suppressions.",
  PRACTITIONER: "Agenda, clients et relances. Le reste s’ouvre avec les permissions ci-dessous.",
  SECRETARY: "Agenda, clients et relances. Le reste s’ouvre avec les permissions ci-dessous.",
};

const lastLoginFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function lastLogin(user: AdminUser): string {
  return user.lastLoginAt ? lastLoginFormat.format(new Date(user.lastLoginAt)) : "Jamais connecté";
}

function initials(user: AdminUser): string {
  return `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toLocaleUpperCase("fr-FR");
}

function Avatar({ user, size = "h-9 w-9" }: { user: AdminUser; size?: string }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full text-xs font-semibold ${size} ${user.active ? "bg-animeo-soft text-animeo-dark" : "bg-animeo-bg text-animeo-muted"}`}>
      {initials(user)}
    </span>
  );
}

function Tag({ children, tone }: { children: string; tone: "positive" | "neutral" }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${tone === "positive" ? "bg-animeo-positive-soft text-animeo-positive" : "bg-animeo-bg text-animeo-muted"}`}>
      {children}
    </span>
  );
}

/**
 * Comptes de l'équipe (refonte A30, maquette validée le 2026-12-08) : un
 * tableau qui tient dans la page sur ordinateur, une liste sur téléphone, et
 * « Gérer » qui ouvre le compte dans un panneau — identité, rôle, code par
 * e-mail, permissions, puis l'accès au compte à part.
 */
export function UsersTab({ users, currentUserId }: { users: AdminUser[]; currentUserId: string }) {
  const [state, action, pending] = useActionState<CreateUserState, FormData>(createUser, undefined);
  const [showForm, setShowForm] = useState(false);
  const [managedId, setManagedId] = useState<string | null>(null);
  // Ajouter des collègues est un module (src/lib/modules.ts).
  const canAddAccounts = hasModule(useCurrentUser()?.modules, "TEAM");
  const activeCount = users.filter((user) => user.active).length;
  const managed = users.find((user) => user.id === managedId) ?? null;

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-semibold text-animeo-dark">Comptes de l’équipe</h2>
            <p className="text-sm text-animeo-muted">
              {users.length} compte{users.length > 1 ? "s" : ""} · {activeCount} actif{activeCount > 1 ? "s" : ""}
            </p>
          </div>
          {canAddAccounts ? (
            showForm
              ? <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Annuler</Button>
              : <Button type="button" onClick={() => setShowForm(true)} icon={<Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.75} />}>Nouveau compte</Button>
          ) : null}
        </div>

        {!canAddAccounts ? (
          <p className="mx-5 mb-4 rounded-xl bg-animeo-bg px-4 py-3 text-sm text-animeo-muted sm:mx-6">{moduleClosedMessage("TEAM")}</p>
        ) : null}

        {showForm && canAddAccounts ? (
          <form action={action} className="mx-5 mb-5 grid gap-3 rounded-2xl border border-animeo-border-soft bg-animeo-bg p-4 sm:mx-6 sm:grid-cols-2 xl:grid-cols-5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-animeo-muted">Prénom</span>
              <input name="firstName" required className={inputClassName} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-animeo-muted">Nom</span>
              <input name="lastName" required className={inputClassName} />
            </label>
            <label className="block xl:col-span-2">
              <span className="mb-1 block text-xs font-medium text-animeo-muted">E-mail</span>
              <input type="email" name="email" required className={inputClassName} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-animeo-muted">Rôle</span>
              <select name="role" defaultValue="PRACTITIONER" className={inputClassName}>
                {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <div className="sm:col-span-2 xl:col-span-5">
              <Button type="submit" disabled={pending}>{pending ? "Création…" : "Créer le compte"}</Button>
            </div>

            {state?.error ? <p role="alert" className="sm:col-span-2 xl:col-span-5 rounded-md bg-animeo-danger-soft px-4 py-3 text-sm font-bold text-animeo-danger">{state.error}</p> : null}
            {state?.resetUrl ? (
              <div className="sm:col-span-2 xl:col-span-5 rounded-md bg-animeo-soft px-4 py-3 text-sm text-animeo-dark">
                <p className="font-extrabold">Compte créé.</p>
                <p className="mt-1">Un e-mail d’invitation a été envoyé. Si l’envoi n’aboutit pas (envoi d’e-mails pas encore configuré), transmettez ce lien vous-même — valable 24 h :</p>
                <code className="mt-2 block break-all rounded-lg bg-white px-3 py-2 text-xs">{state.resetUrl}</code>
              </div>
            ) : null}
          </form>
        ) : null}

        {/* Écran large : le tableau, à colonnes fixes pour tenir dans la largeur. */}
        <table className="hidden w-full table-fixed border-collapse text-left lg:table">
          <thead className="bg-animeo-surface-alt text-xs font-medium text-animeo-muted">
            <tr>
              <th className="px-5 py-2.5 sm:pl-6">Compte</th>
              <th className="w-32 px-3 py-2.5">Rôle</th>
              <th className="w-28 px-3 py-2.5">Double auth.</th>
              <th className="w-28 px-3 py-2.5">Statut</th>
              <th className="w-36 px-3 py-2.5">Dernière connexion</th>
              <th className="w-28 px-5 py-2.5 sm:pr-6"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-animeo-border-soft">
            {users.map((user) => {
              const isSelf = user.id === currentUserId;
              return (
                <tr key={user.id} data-testid="team-row" className={managedId === user.id ? "bg-animeo-soft/40" : ""}>
                  <td className="px-5 py-3 sm:pl-6">
                    <span className={`flex min-w-0 items-center gap-3 ${user.active ? "" : "opacity-60"}`}>
                      <Avatar user={user} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-animeo-dark">
                          {user.firstName} {user.lastName}{isSelf ? <span className="ml-1.5 text-xs font-normal text-animeo-muted">(vous)</span> : null}
                        </span>
                        <span className="block truncate text-xs text-animeo-muted">{user.email}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-3 py-3 text-sm text-animeo-text">{roleLabels[user.role]}</td>
                  <td className="px-3 py-3"><Tag tone={user.twoFactorEnabled ? "positive" : "neutral"}>{user.twoFactorEnabled ? "Activée" : "Désactivée"}</Tag></td>
                  <td className="px-3 py-3"><Tag tone={user.active ? "positive" : "neutral"}>{user.active ? "Actif" : "Désactivé"}</Tag></td>
                  <td className="truncate px-3 py-3 text-sm text-animeo-text">{lastLogin(user)}</td>
                  <td className="px-5 py-3 text-right sm:pr-6">
                    <Button type="button" size="sm" className="handheld:min-h-11" variant="secondary" active={managedId === user.id} onClick={() => setManagedId(user.id)} aria-label={`Gérer le compte ${deNom(user.firstName)} ${user.lastName}`}>
                      Gérer
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Téléphone et tablette : une ligne par compte, qui ouvre le compte. */}
        <ul className="divide-y divide-animeo-border-soft border-t border-animeo-border-soft lg:hidden">
          {users.map((user) => (
            <li key={user.id}>
              <button
                type="button"
                onClick={() => setManagedId(user.id)}
                aria-label={`Gérer le compte ${deNom(user.firstName)} ${user.lastName}`}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-animeo-bg ${user.active ? "" : "opacity-60"}`}
              >
                <Avatar user={user} size="h-10 w-10" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-animeo-dark">
                    {user.firstName} {user.lastName}{user.id === currentUserId ? <span className="ml-1.5 text-xs font-normal text-animeo-muted">(vous)</span> : null}
                  </span>
                  <span className="block truncate text-xs text-animeo-muted">{roleLabels[user.role]} · {lastLogin(user)}</span>
                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                    <Tag tone={user.active ? "positive" : "neutral"}>{user.active ? "Actif" : "Désactivé"}</Tag>
                    <Tag tone={user.twoFactorEnabled ? "positive" : "neutral"}>{user.twoFactorEnabled ? "Code e-mail" : "Sans code e-mail"}</Tag>
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-animeo-muted" />
              </button>
            </li>
          ))}
        </ul>
      </Card>

      {managed ? (
        <AccountPanel key={managed.id} user={managed} isSelf={managed.id === currentUserId} onClose={() => setManagedId(null)} />
      ) : null}
    </div>
  );
}

type Draft = { firstName: string; lastName: string; email: string; role: AdminUser["role"]; twoFactorEnabled: boolean; permissions: string[] };

function draftOf(user: AdminUser): Draft {
  return { firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role, twoFactorEnabled: user.twoFactorEnabled, permissions: [...user.permissions] };
}

function samePermissions(first: string[], second: string[]): boolean {
  return first.length === second.length && first.every((permission) => second.includes(permission));
}

/**
 * Le compte choisi : tout se modifie puis s'enregistre d'un coup ;
 * désactiver et supprimer, à part et confirmés.
 */
function AccountPanel({ user, isSelf, onClose }: { user: AdminUser; isSelf: boolean; onClose: () => void }) {
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft>(() => draftOf(user));
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<"deactivate" | "delete" | null>(null);
  const fullName = `${user.firstName} ${user.lastName}`;

  const profileChanged = draft.firstName !== user.firstName || draft.lastName !== user.lastName || draft.email !== user.email;
  const roleChanged = draft.role !== user.role;
  const twoFactorChanged = draft.twoFactorEnabled !== user.twoFactorEnabled;
  const permissionsChanged = !samePermissions(draft.permissions, user.permissions);
  const dirty = profileChanged || roleChanged || twoFactorChanged || permissionsChanged;

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function togglePermission(key: PermissionKey) {
    update("permissions", draft.permissions.includes(key) ? draft.permissions.filter((permission) => permission !== key) : [...draft.permissions, key]);
  }

  function save() {
    startTransition(async () => {
      setError(null);
      try {
        if (profileChanged) {
          const result = await updateUserProfileAction(user.id, { firstName: draft.firstName, lastName: draft.lastName, email: draft.email });
          if (!result.ok) { setError(result.error); return; }
        }
        if (roleChanged) {
          const result = await setUserRole(user.id, draft.role);
          if (!result.ok) { setError(result.error); return; }
        }
        if (twoFactorChanged) await setUserTwoFactor(user.id, draft.twoFactorEnabled);
        if (permissionsChanged) await setUserPermissions(user.id, draft.permissions as PermissionKey[]);
      } catch (caught) {
        setError(caught instanceof Error && caught.message ? caught.message : "L’enregistrement n’a pas abouti. Réessayez.");
        return;
      }
      notify.success(`Compte ${deNom(draft.firstName)} ${draft.lastName} enregistré.`);
      onClose();
    });
  }

  function changeActive(active: boolean) {
    setConfirming(null);
    startTransition(async () => {
      setError(null);
      const result = await setUserActive(user.id, active);
      if (!result.ok) { setError(result.error); return; }
      notify.success(active ? `Compte ${deNom(fullName)} réactivé.` : `Compte ${deNom(fullName)} désactivé.`);
    });
  }

  function remove() {
    setConfirming(null);
    startTransition(async () => {
      setError(null);
      const result = await deleteUserAction(user.id);
      if (!result.ok) { setError(result.error); return; }
      notify.success(`Compte ${deNom(fullName)} supprimé.`);
      onClose();
    });
  }

  return (
    <SidePanel
      title={fullName}
      meta={user.email}
      onClose={onClose}
      footer={(
        <div className="flex gap-2">
          <Button type="button" disabled={!dirty || pending} onClick={save}>{pending ? "Enregistrement…" : "Enregistrer"}</Button>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>Annuler</Button>
        </div>
      )}
    >
      <div className="space-y-6 p-5">
        {error ? <p role="alert" className="rounded-lg bg-animeo-danger-soft px-3 py-2 text-sm font-semibold text-animeo-danger">{error}</p> : null}

        <section aria-label="Identité" className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-animeo-dark">Prénom</span>
            <input value={draft.firstName} onChange={(event) => update("firstName", event.target.value)} className={inputClassName} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-animeo-dark">Nom</span>
            <input value={draft.lastName} onChange={(event) => update("lastName", event.target.value)} className={inputClassName} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-semibold text-animeo-dark">E-mail</span>
            <input type="email" value={draft.email} onChange={(event) => update("email", event.target.value)} className={inputClassName} />
          </label>
        </section>

        <section className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-animeo-dark">Rôle</span>
            <select value={draft.role} onChange={(event) => update("role", event.target.value as AdminUser["role"])} className={inputClassName}>
              {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <span className="mt-1 block text-xs text-animeo-muted">{roleNotes[draft.role]}</span>
          </label>
          <div className="flex items-center gap-3">
            <Toggle
              compact
              checked={draft.twoFactorEnabled}
              onChange={(enabled) => update("twoFactorEnabled", enabled)}
              label={draft.twoFactorEnabled ? "Activée" : "Désactivée"}
              ariaLabel={`Double authentification par e-mail ${deNom(fullName)}`}
            />
            <span className="text-sm">
              <span className="block text-animeo-dark">Code par e-mail à la connexion</span>
              <span className="block text-xs text-animeo-muted">Double authentification</span>
            </span>
          </div>
        </section>

        <section className="border-t border-animeo-border-soft pt-5">
          <h3 className="text-sm font-semibold text-animeo-dark">Permissions supplémentaires</h3>
          {draft.role === "ADMIN" ? (
            <p className="mt-1 text-sm text-animeo-muted">Un administrateur dispose déjà de toutes les permissions.</p>
          ) : (
            <>
              <p className="mb-2 text-xs text-animeo-muted">En plus de ce que permet le rôle.</p>
              <div className="space-y-1">
                {permissionKeys.map((key) => (
                  <label key={key} className="flex cursor-pointer items-start gap-3 rounded-lg px-1 py-2 hover:bg-animeo-bg">
                    <input type="checkbox" checked={draft.permissions.includes(key)} onChange={() => togglePermission(key)} className="mt-0.5 h-4 w-4 shrink-0 accent-animeo-brand" />
                    <span>
                      <span className="block text-sm text-animeo-dark">{permissionLabels[key]}</span>
                      <span className="block text-xs text-animeo-muted">{permissionNotes[key]}</span>
                    </span>
                  </label>
                ))}
              </div>
            </>
          )}
        </section>

        <section aria-label="Accès au compte" className="rounded-xl border border-animeo-danger-border p-4">
          <h3 className="text-sm font-semibold text-animeo-danger">Accès au compte</h3>
          {isSelf ? (
            <p className="mt-1 text-xs text-animeo-muted">C’est votre compte : vous ne pouvez ni le désactiver ni le supprimer.</p>
          ) : (
            <>
              <p className="mt-1 mb-3 text-xs text-animeo-muted">Désactiver coupe l’accès tout de suite et garde l’historique. Supprimer n’est possible que pour un compte sans activité.</p>
              <div className="flex flex-wrap gap-2">
                {user.active ? (
                  <Button type="button" variant="danger" size="sm" className="handheld:min-h-11" disabled={pending} onClick={() => setConfirming("deactivate")}>Désactiver le compte…</Button>
                ) : (
                  <Button type="button" variant="secondary" size="sm" className="handheld:min-h-11" disabled={pending} onClick={() => changeActive(true)}>Réactiver le compte</Button>
                )}
                <Button type="button" variant="danger" size="sm" className="handheld:min-h-11" disabled={pending} onClick={() => setConfirming("delete")} aria-label={`Supprimer le compte ${deNom(fullName)}`}>Supprimer…</Button>
              </div>
            </>
          )}
        </section>
      </div>

      {confirming === "deactivate" ? (
        <ConfirmModal
          title={`Désactiver le compte ${deNom(fullName)} ?`}
          message="Cette personne ne pourra plus se connecter. Son historique est gardé."
          confirmLabel="Désactiver"
          onConfirm={() => changeActive(false)}
          onClose={() => setConfirming(null)}
        />
      ) : null}
      {confirming === "delete" ? (
        <ConfirmModal
          title="Supprimer ce compte ?"
          message={`Supprimer définitivement le compte ${deNom(fullName)} ? Cette action est irréversible.`}
          confirmLabel="Supprimer"
          onConfirm={remove}
          onClose={() => setConfirming(null)}
        />
      ) : null}
    </SidePanel>
  );
}
