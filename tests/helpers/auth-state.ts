/**
 * Session enregistrée du praticien de test. Une par file de tests : chaque
 * file a sa base, donc ses propres sessions (voir scripts/e2e-files.mjs).
 */
export const PRACTITIONER_STATE = process.env.E2E_AUTH_STATE ?? "tests/.auth/practitioner.json";
