// GENERATED copy (`pnpm mod sync`) of modules/chat/src/payload/migrations/20261229_194411_mod_chat_welcome.ts
// so the local `payload migrate` CLI applies it — do not edit.
import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

// AI Chat → Settings → Welcome: the empty chat's title, text and suggested
// questions. Additive: three columns, two with defaults.

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."kit_modules" ADD COLUMN IF NOT EXISTS "mod_chat_welcome_title" varchar DEFAULT 'What can I help with?';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN IF NOT EXISTS "mod_chat_welcome_text" varchar DEFAULT 'Ask a question to get started.';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN IF NOT EXISTS "mod_chat_welcome_suggestions" varchar;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN IF NOT EXISTS "welcome_title" varchar DEFAULT 'What can I help with?';
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN IF NOT EXISTS "welcome_text" varchar DEFAULT 'Ask a question to get started.';
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN IF NOT EXISTS "welcome_suggestions" varchar;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN IF NOT EXISTS "version_welcome_title" varchar DEFAULT 'What can I help with?';
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN IF NOT EXISTS "version_welcome_text" varchar DEFAULT 'Ask a question to get started.';
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN IF NOT EXISTS "version_welcome_suggestions" varchar;`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."kit_modules" DROP COLUMN IF EXISTS "mod_chat_welcome_title";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN IF EXISTS "mod_chat_welcome_text";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN IF EXISTS "mod_chat_welcome_suggestions";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN IF EXISTS "welcome_title";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN IF EXISTS "welcome_text";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN IF EXISTS "welcome_suggestions";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN IF EXISTS "version_welcome_title";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN IF EXISTS "version_welcome_text";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN IF EXISTS "version_welcome_suggestions";`);
}
