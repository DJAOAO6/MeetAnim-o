import type { Metadata } from "next";
import { AdminView } from "@/components/admin/admin-view";
import { SettingsFrame } from "@/components/settings/settings-frame";
import { requireAdmin } from "@/lib/auth/dal";
import { getAuditLog, getUsers } from "@/lib/admin/users";
import { auditDetails } from "@/lib/admin/audit-details";
import { currentOrganizationId } from "@/lib/organization";

export const metadata: Metadata = { title: "Administration" };

/**
 * Paramètres › Administration : réservé à l'administrateur de l'espace,
 * vérifié ici, côté serveur (requireAdmin renvoie les autres à l'accueil).
 */
export default async function AdminPage() {
  const admin = await requireAdmin();
  // 500 derniers événements : le journal se filtre et se déroule dans la page.
  const [users, auditLog, organizationId] = await Promise.all([getUsers(), getAuditLog(500), currentOrganizationId()]);
  const details = organizationId ? await auditDetails(auditLog, organizationId) : auditLog.map(() => null);

  const safeUsers = users.map((user) => ({
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    permissions: user.permissions,
    active: user.active,
    twoFactorEnabled: user.twoFactorEnabled,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  }));

  const safeAuditLog = auditLog.map((entry, index) => ({
    id: entry.id,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    // Une action faite pendant une assistance est au nom du professionnel,
    // mais c'est la plateforme qui l'a faite : le journal du cabinet le dit.
    userLabel: `${entry.user ? `${entry.user.firstName} ${entry.user.lastName}` : "Système"}${entry.impersonator ? ` — par ${entry.impersonator.firstName} ${entry.impersonator.lastName} (assistance)` : ""}`,
    detail: details[index],
    createdAt: entry.createdAt.toISOString(),
  }));

  return (
    <SettingsFrame active={{ kind: "account", id: "administration" }} label="Administration">
      <AdminView users={safeUsers} auditLog={safeAuditLog} currentUserId={admin.id} />
    </SettingsFrame>
  );
}
