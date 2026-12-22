"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { PhoneMoreSheet } from "@/components/layout/phone-more-sheet";
import { hasPermission, type PermissionKey } from "@/lib/auth/permissions";
import { hasModule, type ModuleKey } from "@/lib/modules";

type BottomNavItem = { label: string; href: string; icon: IconName; module?: ModuleKey; permission?: PermissionKey };

/**
 * Les quatre destinations les plus utilisées au quotidien ; le reste est
 * derrière « Plus ». Une barre à huit entrées serait illisible au pouce.
 */
const items: BottomNavItem[] = [
  { label: "Accueil", href: "/dashboard", icon: "dashboard" },
  { label: "Agenda", href: "/dashboard/agenda", icon: "agenda" },
  { label: "Clients", href: "/dashboard/clients", icon: "clients" },
  { label: "Secteurs", href: "/dashboard/secteurs", icon: "tournees", module: "TOURS", permission: "MANAGE_PUBLIC_SETTINGS" },
  // Sans le module Secteurs, ou sans le droit de les gérer, la quatrième place revient aux relances
  // (une seule des deux est affichée, voir plus bas).
  { label: "Relances", href: "/dashboard/rappels", icon: "bell", module: "REMINDERS" },
];

function isActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Barre du téléphone (maquette validée le 2026-12-22) : une pilule posée à
 * 12 px des bords et 16 px du bas, cinq entrées, la page affichée sur un fond
 * terre cuite clair. Les hauteurs vivent dans globals.css (--bottom-nav-top) :
 * ce qui se pose au-dessus d'elle les lit.
 */
export function MobileBottomNav() {
  const pathname = usePathname();
  const user = useCurrentUser();
  const [moreOpen, setMoreOpen] = useState(false);
  const modules = user?.modules ?? [];
  const visibleItems = items.filter((item) => (!item.module || hasModule(modules, item.module)) && (!item.permission || hasPermission(user, item.permission))).slice(0, 4);
  const elsewhere = !visibleItems.some((item) => isActive(pathname, item.href));

  return (
    <>
      <nav
        aria-label="Navigation principale (mobile)"
        data-bottom-nav
        className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 h-[70px] rounded-full border border-animeo-border-soft bg-animeo-surface px-2 shadow-[0_8px_28px_rgb(var(--theme-shadow-rgb)/0.2)] md:hidden"
      >
        <ul className="flex h-full items-stretch">
          {visibleItems.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href} className="min-w-0 flex-1">
                <Link href={item.href} aria-current={active ? "page" : undefined} className={entryClassName(active)}>
                  <EntryIcon active={active}><Icon name={item.icon} className="h-[22px] w-[22px]" /></EntryIcon>
                  <span className="max-w-full truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0 flex-1">
            <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" aria-expanded={moreOpen} className={`w-full ${entryClassName(elsewhere)}`}>
              <EntryIcon active={elsewhere}><Ellipsis aria-hidden="true" className="h-[22px] w-[22px]" /></EntryIcon>
              <span>Plus</span>
            </button>
          </li>
        </ul>
      </nav>
      {moreOpen ? <PhoneMoreSheet onClose={() => setMoreOpen(false)} remindersInBar={visibleItems.some((item) => item.href === "/dashboard/rappels")} /> : null}
    </>
  );
}

function entryClassName(active: boolean) {
  return `flex h-full flex-col items-center justify-center gap-0.5 text-[11.5px] leading-4 transition ${active ? "font-semibold text-[var(--theme-sidebar-active-text)]" : "font-medium text-animeo-muted"}`;
}

function EntryIcon({ active, children }: { active: boolean; children: ReactNode }) {
  return <span className={`flex h-7 w-[52px] max-w-full items-center justify-center rounded-full ${active ? "bg-[var(--theme-sidebar-active-bg)]" : ""}`}>{children}</span>;
}
