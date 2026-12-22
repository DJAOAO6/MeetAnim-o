"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChartColumn, LifeBuoy, LogOut, MapPinned, Send, Settings, Shield, ShieldCheck, Smartphone, Stethoscope, type LucideIcon } from "lucide-react";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { useInstallApp } from "@/components/layout/install-app";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { IconButton } from "@/components/ui/icon-button";
import { Modal } from "@/components/ui/modal";
import { logout } from "@/lib/auth/actions";
import { clearDayCopy } from "@/lib/offline/day-copy-store";
import { hasPermission } from "@/lib/auth/permissions";
import { initialsFor } from "@/lib/format";
import { hasModule } from "@/lib/modules";

type Tile = { label: string; href: string; icon: LucideIcon; visible: boolean };

/**
 * « Plus » : tout ce qui n'est pas dans la barre du bas, en grandes tuiles
 * (maquette validée le 2026-12-22). Remplace le tiroir latéral du téléphone.
 */
export function PhoneMoreSheet({ onClose, remindersInBar }: {
  onClose: () => void;
  /** Sans Secteurs, les relances sont déjà dans la barre du bas. */
  remindersInBar: boolean;
}) {
  const pathname = usePathname();
  const user = useCurrentUser();
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const modules = user?.modules ?? [];
  const installApp = useInstallApp();

  const tiles: Tile[] = [
    { label: "Relances", href: "/dashboard/rappels", icon: Send, visible: hasModule(modules, "REMINDERS") && !remindersInBar },
    { label: "Carte", href: "/dashboard/carte", icon: MapPinned, visible: hasModule(modules, "TOURS") },
    { label: "Statistiques", href: "/dashboard/statistiques", icon: ChartColumn, visible: hasModule(modules, "STATISTICS") && hasPermission(user, "VIEW_FINANCES") },
    { label: "Prestations", href: "/dashboard/parametres?tab=services", icon: Stethoscope, visible: true },
    { label: "Paramètres", href: "/dashboard/parametres", icon: Settings, visible: true },
    { label: "Aide", href: "/dashboard/parametres/aide", icon: LifeBuoy, visible: true },
    { label: "Administration", href: "/dashboard/parametres/administration", icon: Shield, visible: user?.role === "ADMIN" },
    { label: "Super-admin", href: "/plateforme", icon: ShieldCheck, visible: Boolean(user?.platformAdmin && !user.assistance) },
  ];

  return (
    <>
      <Modal title="Plus" onClose={onClose} size="sm">
        <nav aria-label="Autres pages">
          <ul className="grid grid-cols-3 gap-2.5">
            {tiles.filter((tile) => tile.visible).map(({ label, href, icon: TileIcon }) => {
              const active = !href.includes("?") && pathname === href;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onClose}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-[20px] px-1 text-center text-[13px] font-semibold transition max-[359px]:px-0 max-[359px]:text-[11.5px] max-[359px]:tracking-tight ${active ? "bg-[var(--theme-sidebar-active-bg)] text-[var(--theme-sidebar-active-text)]" : "bg-animeo-soft text-animeo-dark"}`}
                  >
                    <TileIcon aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
                    <span className="max-w-full truncate">{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {installApp.available ? (
          <button type="button" onClick={installApp.install} className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-[20px] border border-animeo-border-soft px-3 text-left">
            <Smartphone aria-hidden="true" className="h-6 w-6 shrink-0 text-animeo-dark" strokeWidth={1.75} />
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-animeo-dark">Installer l’application</span>
              <span className="block text-sm text-animeo-muted">Sur votre écran d’accueil</span>
            </span>
          </button>
        ) : null}
        {user ? (
          <div className="mt-4 flex items-center gap-2 border-t border-animeo-border-soft pt-3">
            <Link href="/dashboard/parametres/compte" onClick={onClose} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl">
              <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-animeo-soft text-sm font-bold text-animeo-dark">{initialsFor(user.firstName, user.lastName)}</span>
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold text-animeo-dark">{user.firstName} {user.lastName}</span>
                <span className="block text-sm text-animeo-muted">Mon compte</span>
              </span>
            </Link>
            <IconButton label="Se déconnecter" onClick={() => setConfirmingLogout(true)} tooltipAlign="end">
              <LogOut aria-hidden="true" className="h-5 w-5" />
            </IconButton>
          </div>
        ) : null}
      </Modal>
      {installApp.guide}
      {confirmingLogout ? (
        <ConfirmModal
          title="Se déconnecter ?"
          message="Vous devrez vous reconnecter avec votre email et votre mot de passe pour accéder de nouveau à votre espace professionnel."
          confirmLabel="Se déconnecter"
          onConfirm={() => { void clearDayCopy(); void logout(); }}
          onClose={() => setConfirmingLogout(false)}
        />
      ) : null}
    </>
  );
}
