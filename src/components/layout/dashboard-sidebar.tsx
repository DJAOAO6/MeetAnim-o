"use client";

import { usePresence } from "@/components/ui/use-presence";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimeoLogo } from "@/components/brand/animeo-logo";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { NotificationsBell } from "@/components/dashboard/notifications-bell";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { OPEN_MENU_EVENT } from "@/components/layout/mobile-bottom-nav";
import { ChevronRight, KeyRound, LifeBuoy, LogOut, PanelLeftClose, PanelLeftOpen, Settings, Shield, ShieldCheck, X } from "lucide-react";
import { SidebarLinkRow, SidebarNavigation } from "@/components/layout/sidebar-navigation";
import { IconButton } from "@/components/ui/icon-button";
import { useSidebar } from "@/components/layout/sidebar-provider";
import { logout } from "@/lib/auth/actions";
import { MobileSearchButton } from "@/components/search/header-search";
import { initialsFor } from "@/lib/format";

const roleLabels: Record<string, string> = {
  ADMIN: "Administrateur",
  PRACTITIONER: "Praticien",
  SECRETARY: "Secrétariat",
};

function isActive(pathname: string, href: string) {
  if (href === "/dashboard") {
    return pathname === href;
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

export function DashboardSidebar({ showAdmin = false, showStatistics = true, showPlatform = false }: { showAdmin?: boolean; showStatistics?: boolean; showPlatform?: boolean }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { collapsed, hoverExpanded, showLabels: contextLabels, toggleCollapsed, handleSidebarHover, tablet, tabletOpen, closeTabletMenu } = useSidebar();
  // Tiroir du téléphone ou menu de la tablette posé par-dessus la page : même
  // voile, même piège de focus, même fermeture (Échap, voile, page choisie).
  const drawerOpen = mobileOpen || tabletOpen;
  function closeDrawer() { setMobileOpen(false); closeTabletMenu(); }

  // Ouverture demandée par la barre de navigation du bas (composant frère,
  // monté par le layout) — voir MobileBottomNav.
  useEffect(() => {
    function open() { setMobileOpen(true); }
    window.addEventListener(OPEN_MENU_EVENT, open);
    return () => window.removeEventListener(OPEN_MENU_EVENT, open);
  }, []);
  // Tiroir ouvert : le focus y entre, y reste (Tab boucle), Échap le ferme,
  // et revient à ce qui l'a ouvert (audit du 2026-12-07, A13).
  const asideRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!drawerOpen) return;
    const aside = asideRef.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () => Array.from(aside?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? []).filter((element) => element.offsetParent !== null);
    focusables()[0]?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") { setMobileOpen(false); closeTabletMenu(); return; }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      else if (!aside?.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); opener?.focus({ preventScroll: true }); };
  }, [drawerOpen, closeTabletMenu]);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenu = usePresence(profileOpen);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  // Sous 768 px la barre est un tiroir de 260 px : le repli n'y a pas cours,
  // et une colonne d'icônes seules dans un tiroir large serait absurde.
  const showLabels = contextLabels || mobileOpen;
  const user = useCurrentUser();

  // Ferme le popover profil au clic en dehors — même logique que
  // AddressAutocomplete (src/components/ui/address-autocomplete.tsx).
  useEffect(() => {
    if (!profileOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) setProfileOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [profileOpen]);

  return (
    <>
      <header className="dashboard-mobile-header fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between border-b border-[var(--theme-sidebar-border)] px-4 text-[var(--theme-sidebar-text-strong)] shadow-sm" style={{ backgroundColor: "var(--theme-sidebar)" }}>
        <Link href="/dashboard" aria-label="1002 Pattes — Accueil">
          <AnimeoLogo size="mobile" tone="light" priority />
        </Link>
        {/* Recherche et cloche dans un même conteneur fixe, pour ne pas
            empiler une seconde barre d'en-tête sous 768px : celles de
            HeaderActions sont masquées sur mobile et vivent ici à la place
            (PROMPT-NOTIFICATIONS.md §B2 bis, option 1).
            Pas de bouton de menu ici : le tiroir s'ouvre par « Menu », dans
            la barre du bas — un seul accès, là où le pouce se trouve. */}
        {/* Cloche en dernier : le panneau s'ancre en `right-0` sur son propre
            conteneur, donc la garder au bord droit évite qu'il ne déborde à
            gauche du viewport. */}
        <div className="flex items-center gap-2" style={{ position: "fixed", right: 16, top: 10, zIndex: 70 }}>
          {/* La recherche de l'en-tête, en plein écran (masquée avec lui sous 768px). */}
          <MobileSearchButton className="flex h-11 w-11 items-center justify-center rounded-md bg-[var(--theme-sidebar-hover)] text-[var(--theme-sidebar-text-strong)]" />
          <NotificationsBell variant="onDark" />
        </div>
      </header>

      {mobileOpen ? <button type="button" aria-label="Fermer le menu" onClick={() => setMobileOpen(false)} className="anim-veil fixed inset-0 z-50 bg-animeo-veil/45 backdrop-blur-[2px] md:hidden" /> : null}
      {/* Tablette : le menu complet s'ouvre par-dessus la page, sans la décaler (lot 1, A07). */}
      {tabletOpen ? <button type="button" aria-label="Fermer le menu" onClick={closeTabletMenu} className="anim-veil fixed inset-0 z-[55] hidden bg-animeo-veil/45 md:block" /> : null}

      <aside
        ref={asideRef}
        aria-label="Menu"
        data-open={mobileOpen}
        data-collapsed={collapsed}
        data-hover-expanded={hoverExpanded}
        onMouseEnter={() => handleSidebarHover(true)}
        onMouseLeave={() => handleSidebarHover(false)}
        // Largeur pilotée par la même variable que le décalage du contenu :
        // les deux ne peuvent pas se désynchroniser, donc pas de bande vide
        // ni de recouvrement pendant l'animation. Sur mobile la barre reste
        // un tiroir de 260 px, le repli n'y a pas de sens.
        // Survol d'une barre réduite : elle reprend sa pleine largeur par
        // -dessus le contenu (ombre portée, z-index au-dessus), sans toucher
        // à --sidebar-width — le contenu reste donc parfaitement immobile.
        className={`dashboard-sidebar fixed inset-y-0 left-0 z-[60] flex w-[260px] flex-col border-r border-[var(--theme-sidebar-border)] px-3 py-6 max-md:short:py-3 text-[var(--theme-sidebar-text)] shadow-[16px_0_45px_rgb(var(--theme-shadow-rgb)/0.2)] transition-[transform,width] duration-200 ease-out ${tabletOpen ? "md:z-[60]" : "md:z-40"} ${tablet && !hoverExpanded ? "md:px-1.5" : ""} ${
          // Les deux ombres se décident dans la même branche : laisser un
          // md:shadow-none dans la partie fixe rendait l'ordre des deux
          // utilitaires dépendant de l'ordre de génération de Tailwind, et
          // c'est « pas d'ombre » qui l'emportait — le flyout se posait alors
          // sur le contenu sans aucune séparation visible.
          hoverExpanded
            ? "md:w-[260px] md:shadow-[16px_0_45px_rgb(var(--theme-shadow-rgb)/0.18)]"
            : "md:w-[var(--sidebar-width)] md:shadow-none"
        }`}
        style={{ backgroundColor: "var(--theme-sidebar)" }}
      >
        <div className={`mb-6 flex min-h-11 items-center gap-2 max-md:short:mb-3 ${showLabels ? "justify-between px-1" : "flex-col"}`}>
          <Link href="/dashboard" onClick={closeDrawer} aria-label="1002 Pattes — Accueil" className="min-w-0">
            <AnimeoLogo size={showLabels ? "sidebar" : "mark"} tone="light" priority />
          </Link>

          {/* Repli : masqué sous md, où la navigation passe par le tiroir. */}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={tablet ? (tabletOpen ? "Refermer le menu" : "Déployer le menu") : collapsed ? "Déployer le menu" : "Réduire le menu"}
            title={tablet ? (tabletOpen ? "Refermer le menu" : "Déployer le menu") : collapsed ? "Déployer le menu" : "Réduire le menu"}
            aria-pressed={tablet ? undefined : !collapsed}
            aria-expanded={tablet ? tabletOpen : undefined}
            className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--theme-sidebar-text-strong)] transition hover:bg-[var(--theme-sidebar-hover)] md:flex"
          >
            {(tablet ? !tabletOpen : collapsed) ? <PanelLeftOpen aria-hidden="true" className="h-5 w-5" /> : <PanelLeftClose aria-hidden="true" className="h-5 w-5" />}
          </button>

          <button type="button" onClick={() => setMobileOpen(false)} aria-label="Fermer le menu" className="dashboard-sidebar-close flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--theme-sidebar-hover)] text-[var(--theme-sidebar-text-strong)]">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <SidebarNavigation pathname={pathname} showStatistics={showStatistics} onNavigate={closeDrawer} forceLabels={mobileOpen} flat={mobileOpen} />

        {mobileOpen ? (
          // Tiroir du téléphone : les réglages et le compte sont visibles,
          // sans sous-menu à ouvrir. Sur ordinateur, le sous-menu du compte
          // reste (branche suivante).
          <div className="mt-3 shrink-0 space-y-0.5 border-t border-[var(--theme-sidebar-border)] pt-3 short:mt-2 short:pt-2">
            <SidebarLinkRow label="Paramètres" href="/dashboard/parametres" icon={Settings} active={isActive(pathname, "/dashboard/parametres")} showLabel onNavigate={() => setMobileOpen(false)} />
            <SidebarLinkRow label="Mon compte" href="/dashboard/compte" icon={KeyRound} active={isActive(pathname, "/dashboard/compte")} showLabel onNavigate={() => setMobileOpen(false)} />
            <SidebarLinkRow label="Aide et contact" href="/dashboard/aide" icon={LifeBuoy} active={isActive(pathname, "/dashboard/aide")} showLabel onNavigate={() => setMobileOpen(false)} />
            {showAdmin ? (
              <SidebarLinkRow label="Administration" href="/dashboard/admin" icon={Shield} active={isActive(pathname, "/dashboard/admin")} showLabel onNavigate={() => setMobileOpen(false)} />
            ) : null}
            {showPlatform ? (
              <SidebarLinkRow label="Super-administration" href="/plateforme" icon={ShieldCheck} active={false} showLabel onNavigate={() => setMobileOpen(false)} />
            ) : null}
            {user ? (
              <div className="flex items-center gap-3 pl-3 pt-2 short:pt-1">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[var(--theme-sidebar-hover)] text-sm font-black text-[var(--theme-sidebar-text-strong)]">{initialsFor(user.firstName, user.lastName)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold text-[var(--theme-sidebar-text-strong)]">{user.firstName}</span>
                  <span className="block truncate text-xs text-[var(--theme-sidebar-text)]">{roleLabels[user.role] ?? user.role}</span>
                </span>
                <IconButton label="Se déconnecter" onClick={() => setLogoutConfirmOpen(true)} tooltipAlign="end">
                  <LogOut aria-hidden="true" className="h-5 w-5" />
                </IconButton>
              </div>
            ) : null}
          </div>
        ) : user ? (
          // relative + le popover en absolute/bottom-full : le sous-menu
          // flotte par-dessus le reste de la sidebar au lieu de le pousser
          // (la sidebar est une colonne flex de hauteur fixe — un sous-menu
          // dans le flux normal redimensionnait toute la navigation
          // au-dessus à chaque ouverture/fermeture).
          <div ref={profileRef} className="relative mt-3 shrink-0 space-y-1 border-t border-[var(--theme-sidebar-border)] pt-3">
            {/* Paramètres en accès direct, au-dessus du compte : il n'était
                atteignable qu'en ouvrant le sous-menu du profil (refonte de
                décembre 2026, diagnostic G5). */}
            <SidebarLinkRow label="Paramètres" href="/dashboard/parametres" icon={Settings} active={isActive(pathname, "/dashboard/parametres")} showLabel={showLabels} stackedLabel={tablet && !showLabels ? "Paramètres" : undefined} onNavigate={closeDrawer} />
            <button
              type="button"
              onClick={() => setProfileOpen((current) => !current)}
              aria-expanded={profileOpen}
              aria-label={showLabels ? undefined : `${user.firstName} — mon compte`}
              title={showLabels ? undefined : `${user.firstName} — mon compte`}
              className={`flex w-full items-center rounded-md py-2.5 text-left transition hover:bg-[var(--theme-sidebar-hover)] ${showLabels ? "gap-3 px-3" : "justify-center px-0"}`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[var(--theme-sidebar-hover)] text-sm font-black text-[var(--theme-sidebar-text-strong)]">{initialsFor(user.firstName, user.lastName)}</span>
              {showLabels ? (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-extrabold text-[var(--theme-sidebar-text-strong)]">{user.firstName}</span>
                    <span className="block truncate text-xs text-[var(--theme-sidebar-text)]">{roleLabels[user.role] ?? user.role}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className={`h-4 w-4 shrink-0 text-[var(--theme-sidebar-text)] transition-transform ${profileOpen ? "-rotate-90" : ""}`} />
                </>
              ) : null}
            </button>

            {profileMenu.mounted ? (
              <div data-closing={profileMenu.closing || undefined} className="anim-pop origin-bottom-left absolute bottom-full left-0 z-20 mb-2 w-56 max-w-[calc(100vw-2rem)] space-y-0.5 rounded-2xl border border-animeo-border bg-white p-1.5 shadow-menu">
                <Link
                  href="/dashboard/compte"
                  onClick={() => { setProfileOpen(false); closeDrawer(); }}
                  aria-current={isActive(pathname, "/dashboard/compte") ? "page" : undefined}
                  className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-animeo-dark transition hover:bg-animeo-bg"
                >
                  <KeyRound aria-hidden="true" className="h-4 w-4" />
                  Mon compte
                </Link>
                <Link
                  href="/dashboard/aide"
                  onClick={() => { setProfileOpen(false); closeDrawer(); }}
                  aria-current={isActive(pathname, "/dashboard/aide") ? "page" : undefined}
                  className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-animeo-dark transition hover:bg-animeo-bg"
                >
                  <LifeBuoy aria-hidden="true" className="h-4 w-4" />
                  Aide et contact
                </Link>
                {showAdmin ? (
                  <Link
                    href="/dashboard/admin"
                    onClick={() => { setProfileOpen(false); closeDrawer(); }}
                    aria-current={isActive(pathname, "/dashboard/admin") ? "page" : undefined}
                    className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-animeo-dark transition hover:bg-animeo-bg"
                  >
                    <Shield aria-hidden="true" className="h-4 w-4" />
                    Administration
                  </Link>
                ) : null}
                {showPlatform ? (
                  <Link
                    href="/plateforme"
                    onClick={() => { setProfileOpen(false); closeDrawer(); }}
                    className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-animeo-dark transition hover:bg-animeo-bg"
                  >
                    <Shield aria-hidden="true" className="h-4 w-4" />
                    Super-administration
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={() => setLogoutConfirmOpen(true)}
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-animeo-danger transition hover:bg-animeo-danger-soft"
                >
                  <LogOut aria-hidden="true" className="h-4 w-4" />
                  Se déconnecter
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </aside>

      {logoutConfirmOpen ? (
        <ConfirmModal
          title="Se déconnecter ?"
          message="Vous devrez vous reconnecter avec votre email et votre mot de passe pour accéder de nouveau à votre espace professionnel."
          confirmLabel="Se déconnecter"
          onConfirm={() => { void logout(); }}
          onClose={() => setLogoutConfirmOpen(false)}
        />
      ) : null}
    </>
  );
}

