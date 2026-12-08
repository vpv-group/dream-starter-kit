import { z } from "zod";

/**
 * Dream CRM env (server-only). Everything is optional: Google sync turns on
 * when one of its two auth modes is configured (docs/SYNC.md).
 *
 * - Per-user Connect (Internal OAuth app): CLIENT_ID + CLIENT_SECRET + TOKEN_KEY.
 * - Domain-wide delegation: SERVICE_ACCOUNT_KEY + WORKSPACE_DOMAIN.
 */
const server = {
  /** OAuth client id of the company's Internal Google OAuth app. */
  MOD_CRM_GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  MOD_CRM_GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  /** 32-byte key (base64) encrypting stored Google refresh tokens (AES-256-GCM). */
  MOD_CRM_TOKEN_KEY: z.string().min(32).optional(),
  /** Previous key while rotating; tokens are re-encrypted on next use. */
  MOD_CRM_TOKEN_KEY_PREVIOUS: z.string().min(32).optional(),
  /** Service-account JSON key authorised for domain-wide delegation. */
  MOD_CRM_GOOGLE_SERVICE_ACCOUNT_KEY: z.string().min(1).optional(),
  /** The Google Workspace domain delegation may act on (e.g. acme.com). */
  MOD_CRM_GOOGLE_WORKSPACE_DOMAIN: z.string().min(1).optional(),
};

export default { server };
