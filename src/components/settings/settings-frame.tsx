"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { BellRing, Building2, CalendarSync, Clock, Globe, KeyRound, LayoutDashboard, LifeBuoy, PanelsTopLeft, Palette, Shield, ShieldCheck, Stethoscope, type LucideIcon } from "lucide-react";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { HandheldPageBar } from "@/components/layout/handheld-page-bar";
import { PageHeader } from "@/components/layout/page-header";
import { hasModule, type ModuleKey } from "@/lib/modules";

/**
 * Les Paramètres en une colonne de sections, sur un seul niveau, rangées en
 * groupes (refonte de décembre 2026, docs/refonte-2026-12/03-ORGANISATION.md).
 * Le groupe « Compte » reprend ce que la fenêtre du compte proposait avant
 * (Mon compte, Administration, Aide et contact) : chacun a son adresse,
 * sous /dashboard/parametres/, et la même colonne.
 */
export type SettingsSection =
  | "cabinet" | "services" | "availability" | "reminders" | "tours"
  | "public" | "booking-page"
  | "appearance" | "navigation" | "integrations";

export type AccountPageId = "compte" | "administration" | "aide";

export type SettingsTarget = { kind: "section"; id: SettingsSection } | { kind: "account"; id: AccountPageId };

/** `hidden` : plus dans le menu, mais son adresse (?tab=) répond encore. */
type SectionEntry = { id: SettingsSection; label: string; icon: LucideIcon; module?: ModuleKey; hidden?: boolean };

const sectionGroups: Array<{ label: string; sections: SectionEntry[] }> = [
  {
    label: "Mon activité",
    sections: [
      { id: "cabinet", label: "Mon cabinet", icon: Building2 },
      { id: "services", label: "Prestations", icon: Stethoscope },
      { id: "availability", label: "Disponibilités", icon: Clock },
      { id: "reminders", label: "Rappels", icon: BellRing },
      // Réglages de l'ancienne page Tournées, retirée du logiciel (2026-12-19).
    ],
  },
  {
    label: "Page de réservation",
    sections: [
      { id: "public", label: "Présentation et lien", icon: Globe },
      { id: "booking-page", label: "Mise en page", icon: PanelsTopLeft, module: "PUBLIC_PAGE" },
    ],
  },
  {
    label: "Mon logiciel",
    sections: [
      { id: "appearance", label: "Apparence", icon: Palette },
      { id: "navigation", label: "Menu et accueil", icon: LayoutDashboard },
      { id: "integrations", label: "Agenda connecté", icon: CalendarSync, module: "CALENDAR_SYNC" },
    ],
  },
];

type AccountEntry = { id: AccountPageId; label: string; hint: string; icon: LucideIcon; adminOnly?: boolean };

const accountPages: AccountEntry[] = [
  { id: "compte", label: "Mon compte", hint: "Profil, e-mail, mot de passe", icon: KeyRound },
  { id: "administration", label: "Administration", hint: "Équipe, droits, journal", icon: Shield, adminOnly: true },
  { id: "aide", label: "Aide et contact", hint: "À qui écrire", icon: LifeBuoy },
];

export const accountPageLabels: Record<AccountPageId, string> = { compte: "Mon compte", administration: "Administration", aide: "Aide et contact" };

/** Les sections ouvertes à l'espace (modules, src/lib/modules.ts). */
export function useVisibleSettingsGroups() {
  const currentUser = useCurrentUser();
  return sectionGroups
    .map((group) => ({ ...group, sections: group.sections.filter((section) => !section.module || hasModule(currentUser?.modules, section.module)) }))
    .filter((group) => group.sections.length > 0);
}

export function settingsHref(target: SettingsTarget): string {
  return target.kind === "section" ? `/dashboard/parametres?tab=${target.id}` : `/dashboard/parametres/${target.id}`;
}

const ACCOUNT_PREFIX = "compte:";

/**
 * Le cadre commun : titre, liste « Section » sur téléphone et tablette,
 * colonne à gauche sur ordinateur. `onNavigate` (page principale) permet de
 * changer de section sans recharger et de demander avant de perdre une
 * saisie ; sans lui, les liens mènent simplement à leur adresse.
 */
export function SettingsFrame({ active, label, onNavigate, children }: { active: SettingsTarget; label: string; onNavigate?: (target: SettingsTarget) => void; children: ReactNode }) {
  const router = useRouter();
  const currentUser = useCurrentUser();
  const groups = useVisibleSettingsGroups()
    .map((group) => ({ ...group, sections: group.sections.filter((section) => !section.hidden) }))
    .filter((group) => group.sections.length > 0);
  const isAdmin = currentUser?.role === "ADMIN";
  const showPlatform = Boolean(currentUser?.platformAdmin && !currentUser.assistance);
  const accounts = accountPages.filter((entry) => !entry.adminOnly || isAdmin);
  const selectValue = active.kind === "section" ? active.id : `${ACCOUNT_PREFIX}${active.id}`;
  const navRef = useRef<HTMLElement>(null);

  // La colonne défile seule quand l'écran est bas : l'entrée active y reste
  // visible, sans faire bouger la page (seule la colonne défile).
  useEffect(() => {
    const nav = navRef.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !current || nav.scrollHeight <= nav.clientHeight) return;
    const navTop = nav.getBoundingClientRect().top;
    const top = current.getBoundingClientRect().top - navTop + nav.scrollTop;
    const bottom = top + current.offsetHeight;
    // Page pas encore défilée : la colonne commence sous le titre et son bas
    // dépasse de l'écran. On ne compte que la partie visible.
    const visible = Math.min(nav.clientHeight, window.innerHeight - Math.max(navTop, 0) - 16);
    if (top < nav.scrollTop) nav.scrollTop = Math.max(0, top - 8);
    else if (bottom > nav.scrollTop + visible) nav.scrollTop = bottom - visible + 8;
  }, [selectValue]);

  function go(target: SettingsTarget) {
    if (onNavigate) onNavigate(target);
    else router.push(settingsHref(target));
  }

  function linkClick(target: SettingsTarget) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      if (!onNavigate || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      onNavigate(target);
    };
  }

  const itemClass = (on: boolean) => `flex min-h-9 w-full items-center gap-2.5 rounded-lg px-3 handheld:min-h-11 text-left text-sm transition ${
    on ? "bg-animeo-soft font-semibold text-animeo-dark" : "text-animeo-text hover:bg-animeo-surface hover:text-animeo-dark"
  }`;

  return (
    <>
      <HandheldPageBar className="pl-4">
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-semibold tracking-tight text-animeo-dark">Paramètres</h1>
      </HandheldPageBar>
      <div className="contents handheld:hidden">
        <PageHeader title="Paramètres" description="Votre activité, votre page de réservation, votre logiciel et votre compte." />
      </div>

      <div className="grid grid-cols-1 gap-6 handheld:mt-1 handheld:gap-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[260px_minmax(0,1fr)]">
        {/* Téléphone et tablette : une liste déroulante au-dessus du contenu,
            groupée comme la colonne de l'ordinateur. */}
        <div className="lg:hidden">
          <label htmlFor="settings-section" className="mb-1.5 block text-xs font-extrabold text-animeo-muted handheld:sr-only">Section</label>
          <select
            id="settings-section"
            value={selectValue}
            onChange={(event) => {
              const value = event.target.value;
              go(value.startsWith(ACCOUNT_PREFIX)
                ? { kind: "account", id: value.slice(ACCOUNT_PREFIX.length) as AccountPageId }
                : { kind: "section", id: value as SettingsSection });
            }}
            className="h-12 w-full rounded-2xl border border-animeo-border bg-white px-4 text-base font-extrabold text-animeo-dark outline-none focus:border-animeo"
          >
            {groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.sections.map((section) => <option key={section.id} value={section.id}>{section.label}</option>)}
              </optgroup>
            ))}
            <optgroup label="Compte">
              {accounts.map((entry) => <option key={entry.id} value={`${ACCOUNT_PREFIX}${entry.id}`}>{entry.label}</option>)}
            </optgroup>
          </select>
          {showPlatform ? (
            <Link href="/plateforme" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-animeo-dark underline-offset-2 hover:underline">
              <ShieldCheck aria-hidden="true" className="h-4 w-4 text-animeo-muted" />
              Super-administration
            </Link>
          ) : null}
        </div>

        <nav ref={navRef} aria-label="Sections des paramètres" className="hidden lg:sticky lg:top-[calc(var(--content-top)+0.5rem)] lg:block lg:max-h-[calc(100dvh-var(--content-top)-1rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:pb-6 lg:pr-1">
          {groups.map((group) => (
            <div key={group.label} role="group" aria-labelledby={`settings-group-${group.label}`} className="mb-5">
              <p id={`settings-group-${group.label}`} className="mb-1.5 px-3 text-xs font-bold text-animeo-muted">{group.label}</p>
              <ul className="space-y-0.5">
                {group.sections.map((section) => {
                  const on = active.kind === "section" && active.id === section.id;
                  const SectionIcon = section.icon;
                  const target: SettingsTarget = { kind: "section", id: section.id };
                  return (
                    <li key={section.id}>
                      <Link href={settingsHref(target)} scroll={false} onClick={linkClick(target)} aria-current={on ? "page" : undefined} className={itemClass(on)}>
                        <SectionIcon aria-hidden="true" className={`h-4 w-4 shrink-0 ${on ? "text-animeo" : "text-animeo-muted"}`} strokeWidth={1.75} />
                        <span className="truncate">{section.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <div role="group" aria-labelledby="settings-group-compte">
            <p id="settings-group-compte" className="mb-1.5 px-3 text-xs font-bold text-animeo-muted">Compte</p>
            <ul className="space-y-0.5">
              {accounts.map((entry) => {
                const on = active.kind === "account" && active.id === entry.id;
                const EntryIcon = entry.icon;
                const target: SettingsTarget = { kind: "account", id: entry.id };
                return (
                  <li key={entry.id}>
                    <Link href={settingsHref(target)} onClick={linkClick(target)} aria-current={on ? "page" : undefined} className={`${itemClass(on)} items-start py-2`}>
                      <EntryIcon aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${on ? "text-animeo" : "text-animeo-muted"}`} strokeWidth={1.75} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          {entry.label}
                          {entry.adminOnly ? <span className="rounded-full bg-animeo-surface-alt px-1.5 py-px text-[11px] font-semibold text-animeo-text">Admin</span> : null}
                        </span>
                        <span className="block text-xs font-normal text-animeo-muted">{entry.hint}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
              {showPlatform ? (
                <li>
                  <Link href="/plateforme" className={itemClass(false)}>
                    <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted" strokeWidth={1.75} />
                    <span className="truncate">Super-administration</span>
                  </Link>
                </li>
              ) : null}
            </ul>
          </div>
        </nav>

        <section aria-label={label} className="min-w-0">
          {children}
        </section>
      </div>
    </>
  );
}
