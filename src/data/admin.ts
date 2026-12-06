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
};
