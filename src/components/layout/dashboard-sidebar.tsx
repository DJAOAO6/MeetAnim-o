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
import { ChevronsUpDown, KeyRound, PanelLeftClose, PanelLeftOpen, LifeBuoy, LogOut, Settings, Shield, ShieldCheck, X } from "lucide-react";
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
  const { collapsed, hoverExpanded, showLabels: contextLabels, handleSidebarHover, tablet, tabletOpen, closeTabletMenu, toggleCollapsed } = useSidebar();
  // Menu replié, déplié au survol : il recouvre le bouton de repli de la
  // barre du haut ; un bouton à côté du logo le garde ouvert.
  const toggleLabel = tablet ? (tabletOpen ? "Refermer le menu" : "Déployer le menu") : collapsed ? "Déployer le menu" : "Réduire le menu";
  const showOpenIcon = tablet ? !tabletOpen : collapsed;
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

  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  // Élément à placer sous le focus à l'ouverture (clavier comme souris).
  const profileFocusTarget = useRef<"first" | "last">("first");

  function profileItems() {
    return Array.from(profileMenuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  }
  function openProfileMenu(focus: "first" | "last") {
    profileFocusTarget.current = focus;
    setProfileOpen(true);
  }
  function closeProfileMenu(returnFocus: boolean) {
    setProfileOpen(false);
    if (returnFocus) profileButtonRef.current?.focus({ preventScroll: true });
  }
  function handleProfileMenuKey(event: React.KeyboardEvent<HTMLDivElement>) {
    const items = profileItems();
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      items[event.key === "Home" ? 0 : items.length - 1]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeProfileMenu(true);
    } else if (event.key === "Tab") {
      setProfileOpen(false);
    }
  }

  // Ouvert : le focus va sur la première (ou la dernière) entrée.
  useEffect(() => {
    if (!profileOpen) return;
    const items = profileItems();
    (profileFocusTarget.current === "last" ? items[items.length - 1] : items[0])?.focus({ preventScroll: true });
  }, [profileOpen]);

  // Fermé au clic en dehors, avec Échap (où que soit le focus) et au
  // changement de page.
  useEffect(() => {
    if (!profileOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) setProfileOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeProfileMenu(true);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileOpen]);
  const [profilePath, setProfilePath] = useState(pathname);
  if (profilePath !== pathname) {
    setProfilePath(pathname);
    setProfileOpen(false);
  }

  return (
    <>
      <header className="dashboard-mobile-header fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between border-b border-[var(--theme-sidebar-border)] px-4 text-[var(--theme-sidebar-text-strong)] shadow-sm" style={{ backgroundColor: "var(--theme-sidebar)" }}>
        <Link href="/dashboard" aria-label="1002 Pattes — Accueil">
          <AnimeoLogo size="mobile" tone="light" priority />
        </Link>
        {/* Recherche et cloche dans un même conteneur fixe, pour ne pas
            empiler une seconde barre d'en-tête sous 768px : celles de
            la barre du haut sont masquées sur mobile et vivent ici à la place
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
        className={`dashboard-sidebar fixed inset-y-0 left-0 z-[60] flex w-[260px] flex-col px-3 py-6 max-md:border-r max-md:border-[var(--theme-sidebar-border)] max-md:shadow-[16px_0_45px_rgb(var(--theme-shadow-rgb)/0.2)] max-md:short:py-3 md:inset-y-[var(--layout-gap)] md:left-[var(--layout-gap)] md:rounded-floating md:border md:border-floating-border md:py-3 md:shadow-raised text-[var(--theme-sidebar-text)] transition-[transform,width] duration-200 ease-out ${tabletOpen ? "md:z-[60]" : "md:z-50"} ${tablet && !hoverExpanded ? "md:px-1.5" : ""} ${
          // Carte flottante (layout L1) : même ombre surélevée réduite,
          // dépliée au survol ou ouverte par-dessus sur tablette.
          hoverExpanded ? "md:w-[260px]" : "md:w-[var(--sidebar-width,260px)]"
        }`}
        style={{ backgroundColor: "var(--theme-sidebar)" }}
      >
        {/* En-tête du menu : logo à gauche, bouton de repli à droite (layout
            L1, le bouton a quitté la barre du haut) ; réduit ou en tablette,
            l'un au-dessus de l'autre. Le bouton de fermeture ne sert qu'au
            tiroir du téléphone. */}
        <div className={`mb-6 flex min-h-11 shrink-0 items-center gap-2 max-md:short:mb-3 md:mb-3 ${showLabels ? "justify-between px-1" : "flex-col justify-center"}`}>
          <Link href="/dashboard" onClick={closeDrawer} aria-label="1002 Pattes — Accueil" className="min-w-0">
            <AnimeoLogo size={mobileOpen ? "sidebar" : showLabels ? "topbar" : "mark"} tone="light" priority />
          </Link>

          {/* Repli : sur ordinateur, réduit ou déplie pour de bon (déplié au
              survol, il garde le menu ouvert) ; sur tablette, ouvre ou
              referme le menu par-dessus la page. */}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={toggleLabel}
            title={toggleLabel}
            aria-pressed={tablet ? undefined : !collapsed}
            aria-expanded={tablet ? tabletOpen : undefined}
            className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--theme-sidebar-text)] transition hover:bg-[var(--theme-sidebar-hover)] hover:text-[var(--theme-sidebar-text-strong)] md:flex"
          >
            {showOpenIcon ? <PanelLeftOpen aria-hidden="true" className="h-5 w-5" /> : <PanelLeftClose aria-hidden="true" className="h-5 w-5" />}
          </button>
          <button type="button" onClick={() => setMobileOpen(false)} aria-label="Fermer le menu" className="dashboard-sidebar-close flex h-11 w-11 md:hidden shrink-0 items-center justify-center rounded-xl bg-[var(--theme-sidebar-hover)] text-[var(--theme-sidebar-text-strong)]">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <SidebarNavigation pathname={pathname} showStatistics={showStatistics} onNavigate={closeDrawer} forceLabels={mobileOpen} flat={mobileOpen} />

        {mobileOpen ? (
          // Tiroir du téléphone : les réglages et le compte sont visibles,
          // sans sous-menu à ouvrir. Sur ordinateur, le sous-menu du compte
          // reste (branche suivante).
          <div className="mt-3 shrink-0 space-y-0.5 border-t border-[var(--theme-sidebar-border)] pt-3 short:mt-2 short:pt-2">
            <SidebarLinkRow label="Paramètres" href="/dashboard/parametres" icon={Settings} active={pathname === "/dashboard/parametres"} showLabel onNavigate={() => setMobileOpen(false)} />
            <SidebarLinkRow label="Mon compte" href="/dashboard/parametres/compte" icon={KeyRound} active={isActive(pathname, "/dashboard/parametres/compte")} showLabel onNavigate={() => setMobileOpen(false)} />
            <SidebarLinkRow label="Aide et contact" href="/dashboard/parametres/aide" icon={LifeBuoy} active={isActive(pathname, "/dashboard/parametres/aide")} showLabel onNavigate={() => setMobileOpen(false)} />
            {showAdmin ? (
              <SidebarLinkRow label="Administration" href="/dashboard/parametres/administration" icon={Shield} active={isActive(pathname, "/dashboard/parametres/administration")} showLabel onNavigate={() => setMobileOpen(false)} />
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
          // La carte du compte est un seul bouton ; sa fenêtre (Paramètres,
          // Se déconnecter) flotte au-dessus d'elle, ou à droite de l'avatar
          // quand le menu est replié, sans pousser le reste du menu.
          <div ref={profileRef} className="relative mt-3 shrink-0 border-t border-[var(--theme-sidebar-border)] pt-3">
            <button
              ref={profileButtonRef}
              id="account-menu-button"
              type="button"
              onClick={() => (profileOpen ? closeProfileMenu(false) : openProfileMenu("first"))}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  openProfileMenu(event.key === "ArrowUp" ? "last" : "first");
                }
              }}
              aria-haspopup="menu"
              aria-expanded={profileOpen}
              aria-controls={profileOpen ? "account-menu" : undefined}
              aria-label={showLabels ? undefined : `${user.firstName} — menu du compte`}
              title={showLabels ? undefined : `${user.firstName} — menu du compte`}
              data-testid="account-menu-button"
              className={`flex w-full items-center rounded-lg border border-[var(--theme-sidebar-border)] py-2 text-left transition ${profileOpen ? "bg-[var(--theme-sidebar-hover)]" : "hover:bg-[var(--theme-sidebar-hover)]"} ${showLabels ? "gap-3 px-2.5" : "justify-center px-0"}`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-animeo-soft text-xs font-bold text-animeo-dark">{initialsFor(user.firstName, user.lastName)}</span>
              {showLabels ? (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[var(--theme-sidebar-text-strong)]">{user.firstName}</span>
                    <span className="block truncate text-xs text-[var(--theme-sidebar-text)]">{roleLabels[user.role] ?? user.role}</span>
                  </span>
                  <ChevronsUpDown aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--theme-sidebar-text)]" />
                </>
              ) : null}
            </button>

            {profileMenu.mounted ? (
              <div
                ref={profileMenuRef}
                id="account-menu"
                role="menu"
                aria-labelledby="account-menu-button"
                onKeyDown={handleProfileMenuKey}
                data-closing={profileMenu.closing || undefined}
                className={`anim-pop absolute z-20 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-animeo-border bg-white p-1.5 shadow-menu ${
                  showLabels ? "bottom-full left-0 mb-2 origin-bottom-left" : "bottom-0 left-full ml-3 origin-bottom-left"
                }`}
              >
                <div role="none" className="mb-1 border-b border-animeo-border-soft px-3 pb-2.5 pt-2">
                  <p className="truncate text-sm font-semibold text-animeo-dark">{user.firstName}</p>
                  <p className="truncate text-xs text-animeo-muted">{user.email}</p>
                </div>
                <Link
                  role="menuitem"
                  tabIndex={-1}
                  href="/dashboard/parametres"
                  onClick={() => { closeProfileMenu(true); closeDrawer(); }}
                  className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-animeo-dark outline-none transition hover:bg-animeo-bg focus-visible:bg-animeo-bg"
                >
                  <Settings aria-hidden="true" className="h-4 w-4 text-animeo-muted" />
                  Paramètres
                </Link>
                <button
                  role="menuitem"
                  tabIndex={-1}
                  type="button"
                  onClick={() => { closeProfileMenu(false); setLogoutConfirmOpen(true); }}
                  className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-animeo-danger outline-none transition hover:bg-animeo-danger-soft focus-visible:bg-animeo-danger-soft"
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

