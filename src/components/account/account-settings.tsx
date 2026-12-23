"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DayCopyCard } from "@/components/offline/day-copy";
import { notify } from "@/lib/notify";
import { changePasswordAction, revokeOtherSessionsAction, setOwnTwoFactorAction, updateOwnProfileAction, type AccountOverview, type AccountResult } from "@/lib/auth/account-actions";
import { useConfirm } from "@/components/ui/confirm-provider";
import { Field as SettingsField, ImagePicker, inputClassName as settingsInputClassName } from "@/components/settings/settings-fields";
import { useUnsavedChangesWarning } from "@/components/ui/unsaved-changes-warning";
import { initialsFor } from "@/lib/format";

const inputClassName = "h-12 w-full rounded-md border border-animeo-border-strong bg-animeo-surface px-4 text-sm text-animeo-dark outline-none transition focus:border-animeo";
const dateFormatter = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const dayFormatter = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });

function Field({ label, name, autoComplete }: { label: string; name: string; autoComplete: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-animeo-muted">{label}</span>
      <input type="password" name={name} autoComplete={autoComplete} required className={inputClassName} />
    </label>
  );
}

/**
 * L'identifiant qui va avec un champ « mot de passe », invisible à l'écran.
 * Sans lui, le gestionnaire de mots de passe du navigateur écrit l'e-mail
 * dans le premier champ venu : la recherche du haut de page.
 */
function LoginForPasswordManager({ email }: { email: string }) {
  return <input type="text" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="hidden" />;
}

/** Sessions montrées avant « Voir les … connexions ». */
const SESSIONS_SHOWN = 5;

function Outcome({ result }: { result: AccountResult | undefined }) {
  if (!result) return null;
  return result.ok
    ? <p role="status" className="rounded-md bg-animeo-soft px-4 py-3 text-sm font-bold text-animeo-dark">{result.message}</p>
    : <p role="alert" className="rounded-md bg-animeo-danger-soft px-4 py-3 text-sm font-bold text-animeo-danger">{result.error}</p>;
}

/** Un nom lisible pour un navigateur, d'après ce qu'il annonce. */
function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return "Appareil inconnu";
  const browser = /Edg\//.test(userAgent) ? "Edge" : /Firefox\//.test(userAgent) ? "Firefox" : /Chrome\//.test(userAgent) ? "Chrome" : /Safari\//.test(userAgent) ? "Safari" : "Navigateur";
  const system = /iPhone|iPad/.test(userAgent) ? "iPhone ou iPad" : /Android/.test(userAgent) ? "Android" : /Windows/.test(userAgent) ? "Windows" : /Mac OS X/.test(userAgent) ? "Mac" : /Linux/.test(userAgent) ? "Linux" : "système inconnu";
  return `${browser} sur ${system}`;
}

type ProfileDraft = { firstName: string; lastName: string; phone: string; photo: string };

/**
 * Profil (Paramètres › Mon compte) : prénom et nom du compte ; téléphone et
 * photo de Mon cabinet pour qui peut le modifier. L'e-mail sert à se
 * connecter : affiché, pas modifiable ici.
 */
function ProfileCard({ overview }: { overview: AccountOverview }) {
  const router = useRouter();
  const initial: ProfileDraft = { firstName: overview.firstName, lastName: overview.lastName, phone: overview.cabinet?.phone ?? "", photo: overview.cabinet?.photo ?? "" };
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [saving, startSaving] = useTransition();
  const changes = (Object.keys(draft) as Array<keyof ProfileDraft>).filter((key) => draft[key] !== saved[key]).length;
  const dirty = changes > 0;
  useUnsavedChangesWarning(dirty);

  function update(key: keyof ProfileDraft, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startSaving(async () => {
      const result = await updateOwnProfileAction({
        firstName: draft.firstName,
        lastName: draft.lastName,
        ...(overview.cabinet ? { cabinet: { phone: draft.phone, photo: draft.photo } } : {}),
      });
      if (!result.ok) { notify.error(result.error); return; }
      setSaved(draft);
      notify.success(result.message);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card className="p-5 sm:p-6">
        <h2 className="font-extrabold text-animeo-dark">Profil</h2>
        <p className="mt-1 text-sm text-animeo-muted">Votre nom apparaît dans l’agenda et dans le journal de l’équipe.</p>
        <div className="mt-5">
          {overview.cabinet ? (
            <ImagePicker label="Photo" value={draft.photo} onChange={(next) => update("photo", next)} />
          ) : (
            <div className="flex items-center gap-4">
              <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full bg-animeo-soft text-xl font-semibold text-animeo">{initialsFor(draft.firstName, draft.lastName)}</span>
              <p className="text-sm text-animeo-muted">Vos initiales vous représentent dans le logiciel.</p>
            </div>
          )}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <SettingsField label="Prénom"><input value={draft.firstName} onChange={(event) => update("firstName", event.target.value)} className={settingsInputClassName} autoComplete="given-name" required maxLength={80} /></SettingsField>
          <SettingsField label="Nom"><input value={draft.lastName} onChange={(event) => update("lastName", event.target.value)} className={settingsInputClassName} autoComplete="family-name" required maxLength={80} /></SettingsField>
          <SettingsField id="account-email" label="E-mail" hint="Sert à vous connecter.">
            <input value={overview.email} readOnly aria-describedby="account-email-hint" className={`${settingsInputClassName} bg-animeo-surface-alt text-animeo-muted`} />
          </SettingsField>
          {overview.cabinet ? (
            <SettingsField id="account-phone" label="Téléphone" hint="Aussi affiché dans Mon cabinet.">
              <input type="tel" value={draft.phone} onChange={(event) => update("phone", event.target.value)} aria-describedby="account-phone-hint" className={settingsInputClassName} autoComplete="tel" maxLength={30} />
            </SettingsField>
          ) : null}
        </div>
      </Card>

      <div className="sticky bottom-[calc(var(--bottom-nav-top)+0.75rem)] z-10 flex flex-wrap items-center justify-end gap-x-3 gap-y-2 rounded-lg border border-animeo-border bg-animeo-surface/95 p-3 backdrop-blur md:bottom-4">
        <p role="status" data-testid="account-dirty-status" className="flex w-full items-center gap-2 text-sm font-medium text-animeo-dark empty:hidden sm:mr-auto sm:w-auto">
          {dirty ? (
            <>
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-animeo-warning" />
              {changes === 1 ? "1 modification non enregistrée" : `${changes} modifications non enregistrées`}
            </>
          ) : null}
        </p>
        <div className="ml-auto flex gap-2 max-md:w-full max-md:[&>button]:flex-1">
          {dirty ? <Button type="button" variant="secondary" onClick={() => setDraft(saved)} disabled={saving}>Annuler</Button> : null}
          <Button type="submit" disabled={saving || !dirty}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
        </div>
      </div>
    </form>
  );
}

export function AccountSettings({ overview }: { overview: AccountOverview }) {
  const confirm = useConfirm();
  const [passwordResult, changePassword, changingPassword] = useActionState<AccountResult | undefined, FormData>(changePasswordAction, undefined);
  const [twoFactorPassword, setTwoFactorPassword] = useState("");
  const [twoFactorResult, setTwoFactorResult] = useState<AccountResult | undefined>();
  const [togglingTwoFactor, startTwoFactor] = useTransition();
  const [revoking, startRevoking] = useTransition();
  const [allSessions, setAllSessions] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  function toggleTwoFactor() {
    startTwoFactor(async () => {
      const result = await setOwnTwoFactorAction(!overview.twoFactorEnabled, twoFactorPassword);
      setTwoFactorResult(result);
      if (result.ok) setTwoFactorPassword("");
    });
  }

  async function revokeOthers() {
    const ok = await confirm({
      title: "Déconnecter les autres appareils ?",
      message: "Chaque autre appareil devra se reconnecter avec le mot de passe. Celui-ci reste connecté.",
      confirmLabel: "Déconnecter",
    });
    if (!ok) return;
    startRevoking(async () => {
      const result = await revokeOtherSessionsAction();
      if (result.ok) notify.success(result.message);
      else notify.error(result.error);
    });
  }

  return (
    <div className="max-w-3xl space-y-4">
      <ProfileCard overview={overview} />

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-animeo-soft text-animeo"><KeyRound className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-extrabold text-animeo-dark">Mot de passe</h2>
            <p className="text-sm text-animeo-muted">Modifié le {dayFormatter.format(new Date(overview.passwordChangedAt))}</p>
          </div>
          <Button type="button" variant="secondary" aria-expanded={passwordOpen} aria-controls="account-password-form" onClick={() => setPasswordOpen((open) => !open)}>
            {passwordOpen ? "Fermer" : "Modifier"}
          </Button>
        </div>
        {passwordOpen ? (
          <form id="account-password-form" action={changePassword} className="anim-fold mt-5 space-y-3 border-t border-animeo-border-soft pt-5">
            <p className="text-sm text-animeo-muted">10 caractères au moins, avec une minuscule, une majuscule, un chiffre et un caractère spécial. Vos autres appareils seront déconnectés.</p>
            <LoginForPasswordManager email={overview.email} />
            <Field label="Mot de passe actuel" name="currentPassword" autoComplete="current-password" />
            <Field label="Nouveau mot de passe" name="newPassword" autoComplete="new-password" />
            <Field label="Nouveau mot de passe, encore" name="confirmPassword" autoComplete="new-password" />
            <Outcome result={passwordResult} />
            <Button type="submit" disabled={changingPassword}>{changingPassword ? "Enregistrement…" : "Changer le mot de passe"}</Button>
          </form>
        ) : passwordResult?.ok ? <div className="mt-4"><Outcome result={passwordResult} /></div> : null}
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-extrabold text-animeo-dark"><ShieldCheck aria-hidden="true" className="h-4 w-4 text-animeo" />Double authentification</h2>
        <p className="mt-1 text-sm text-animeo-muted">
          {overview.twoFactorEnabled
            ? "Activée : un code envoyé par e-mail vous est demandé à chaque connexion. Même avec votre mot de passe, personne n’entre sans ce code."
            : "Désactivée. Activez-la : un code envoyé par e-mail sera demandé à chaque connexion, ce qui protège votre espace si votre mot de passe fuit."}
        </p>
        <form
          className="mt-4 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            toggleTwoFactor();
          }}
        >
          <LoginForPasswordManager email={overview.email} />
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-animeo-muted">Mot de passe actuel, pour confirmer</span>
            <input type="password" value={twoFactorPassword} onChange={(event) => setTwoFactorPassword(event.target.value)} autoComplete="current-password" className={inputClassName} />
          </label>
          <Outcome result={twoFactorResult} />
          <Button type="submit" variant={overview.twoFactorEnabled ? "secondary" : "primary"} disabled={togglingTwoFactor || !twoFactorPassword || (overview.twoFactorEnabled && overview.platformAdmin)}>
            {togglingTwoFactor ? "Enregistrement…" : overview.twoFactorEnabled ? "Désactiver" : "Activer la double authentification"}
          </Button>
        </form>
      </Card>

      <DayCopyCard />

      <Card className="p-5 sm:p-6">
        <h2 className="font-extrabold text-animeo-dark">Appareils connectés</h2>
        <p className="mt-1 text-sm text-animeo-muted">Les sessions ouvertes avec votre compte. {overview.platformAdmin ? "Une session dure 7 jours au plus." : "Une session s’arrête après 7 jours sans visite, et au bout de 30 jours dans tous les cas."}</p>
        <ul className="mt-4 divide-y divide-animeo-border-soft">
          {overview.sessions.map((session, index) => (
            <li key={session.id} className={`${index >= SESSIONS_SHOWN && !allSessions && !session.current ? "hidden" : "flex"} flex-wrap items-center justify-between gap-2 py-3 text-sm`}>
              <span className="font-bold text-animeo-dark">{deviceLabel(session.userAgent)}{session.current ? <span className="ml-2 rounded-full bg-animeo-soft px-2 py-0.5 text-xs font-extrabold">Cet appareil</span> : null}</span>
              <span className="text-animeo-muted">Connexion le {dateFormatter.format(new Date(session.createdAt))}</span>
            </li>
          ))}
        </ul>
        {/* Les dernières connexions d'abord, le reste sur demande. */}
        {overview.sessions.length > SESSIONS_SHOWN && !allSessions ? (
          <div className="border-t border-animeo-border-soft pt-2">
            <Button type="button" variant="ghost" className="w-full" onClick={() => setAllSessions(true)}>Voir les {overview.sessions.length} connexions</Button>
          </div>
        ) : null}
        <Button type="button" variant="secondary" className="mt-4 max-md:w-full" disabled={revoking || overview.sessions.every((session) => session.current)} onClick={revokeOthers}>
          {revoking ? "Déconnexion…" : "Déconnecter les autres appareils"}
        </Button>
      </Card>
    </div>
  );
}
