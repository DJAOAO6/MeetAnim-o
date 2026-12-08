export type AdminUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "ADMIN" | "PRACTITIONER" | "SECRETARY";
  permissions: string[];
  active: boolean;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

export type AuditLogEntry = {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  userLabel: string;
  /** Ce qui est concerné et ce qui a changé, en mots (src/lib/admin/audit-details.ts). */
  detail: string | null;
  createdAt: string;
};

export const roleLabels: Record<AdminUser["role"], string> = {
  ADMIN: "Administrateur",
  PRACTITIONER: "Praticien",
  SECRETARY: "Secrétariat",
};

export const auditActionLabels: Record<string, string> = {
  LOGIN_SUCCEEDED: "Connexion réussie",
  LOGIN_FAILED: "Tentative de connexion échouée",
  LOGOUT: "Déconnexion",
  PASSWORD_RESET_REQUESTED: "Réinitialisation de mot de passe demandée",
  PASSWORD_RESET_COMPLETED: "Mot de passe réinitialisé",
  TWO_FACTOR_CODE_SENT: "Code de vérification envoyé",
  TWO_FACTOR_VERIFIED: "Vérification en deux étapes réussie",
  TWO_FACTOR_FAILED: "Vérification en deux étapes échouée",
  CLIENT_VIEWED: "Fiche client consultée",
  CLIENT_CREATED: "Fiche client créée",
  CLIENT_UPDATED: "Fiche client modifiée",
  CLIENT_DELETED: "Fiche client supprimée",
  CLIENT_DATA_EXPORTED: "Données client exportées",
  CLIENT_DOCUMENT_ADDED: "Document joint à une fiche client",
  CLIENT_DOCUMENT_UPDATED: "Document d’une fiche client modifié",
  CLIENT_DOCUMENT_DELETED: "Document d’une fiche client supprimé",
  USER_CREATED: "Compte créé",
  USER_UPDATED: "Compte modifié",
  USER_DEACTIVATED: "Compte désactivé",
  APPOINTMENT_CREATED: "Rendez-vous créé",
  APPOINTMENT_UPDATED: "Rendez-vous modifié",
  APPOINTMENT_STATUS_CHANGED: "Statut du rendez-vous modifié",
  ANIMAL_DELETED: "Fiche animal supprimée",
  ANIMAL_UPDATED: "Fiche animal modifiée",
  ASSISTANCE_STARTED: "Assistance ouverte par la plateforme",
  ASSISTANCE_ENDED: "Assistance terminée",
  INVITATION_SENT: "Invitation envoyée",
  INVITATION_REVOKED: "Invitation annulée",
  ORGANIZATION_CREATED: "Espace professionnel ouvert",
  ONBOARDING_COMPLETED: "Configuration initiale terminée",
  MODULES_CHANGED: "Modules de l’espace modifiés",
  REMINDER_CREATED: "Relance programmée",
  REMINDER_UPDATED: "Relance modifiée",
  REMINDER_SENT: "Relance envoyée",
  REMINDER_IGNORED: "Relance ignorée",
  CALENDAR_CONNECTED: "Agenda externe connecté",
  CALENDAR_DISCONNECTED: "Agenda externe déconnecté",
  CALENDAR_SETTINGS_UPDATED: "Réglages de l’agenda externe modifiés",
  CALENDAR_FEED_TOKEN_REGENERATED: "Lien d’abonnement à l’agenda renouvelé",
  CLIENTS_IMPORTED: "Clients importés",
  CLIENT_IMPORT_UNDONE: "Import de clients annulé",
  CLIENTS_GEOCODED: "Adresses des clients localisées",
  CLIENT_ARCHIVED: "Fiche client archivée",
  CLIENT_RESTORED: "Fiche client restaurée",
  PLACE_UPDATED: "Lieu d’un animal modifié",
  PLACE_DELETED: "Lieu d’un animal supprimé",
  DOCUMENT_CREATED: "Document créé",
  DOCUMENT_FINALIZED: "Document finalisé",
  DOCUMENT_DELETED: "Document supprimé",
  SETTINGS_UPDATED: "Paramètres modifiés",
  ORGANIZATION_SUSPENDED: "Espace suspendu",
  ORGANIZATION_REACTIVATED: "Espace réactivé",
  ORGANIZATION_DELETION_SCHEDULED: "Suppression de l’espace programmée",
  ORGANIZATION_DELETION_CANCELLED: "Suppression de l’espace annulée",
  ORGANIZATION_EXPORTED: "Données de l’espace exportées",
  VERIFICATION_REQUESTED: "Vérification du numéro demandée",
  VERIFICATION_APPROVED: "Numéro vérifié",
  VERIFICATION_REJECTED: "Numéro refusé",
};

/** Filtre « Type d'événement » du journal. */
export type AuditCategory = "access" | "clients" | "appointments" | "accounts";

export const auditCategoryLabels: Record<AuditCategory, string> = {
  access: "Connexions",
  clients: "Fiches clients et animaux",
  appointments: "Rendez-vous et agendas",
  accounts: "Comptes, droits et réglages",
};

export function auditCategory(action: string): AuditCategory {
  if (/^(LOGIN|LOGOUT|PASSWORD|TWO_FACTOR)/.test(action)) return "access";
  if (/^(CLIENT|ANIMAL|PLACE|REMINDER)/.test(action)) return "clients";
  if (/^(APPOINTMENT|CALENDAR)/.test(action)) return "appointments";
  return "accounts";
}

/** Point de couleur : rouge pour un échec, orange pour ce qui touche aux droits, aux exports ou aux effacements. */
export function auditTone(action: string): "danger" | "warning" | "neutral" {
  if (action === "LOGIN_FAILED" || action === "TWO_FACTOR_FAILED") return "danger";
  if (/^(USER_|ASSISTANCE_|MODULES_CHANGED|ORGANIZATION_)/.test(action) || /(EXPORTED|DELETED)$/.test(action)) return "warning";
  return "neutral";
}
