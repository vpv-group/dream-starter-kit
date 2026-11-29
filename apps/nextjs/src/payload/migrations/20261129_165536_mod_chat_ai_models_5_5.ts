// GENERATED copy (`pnpm mod sync`) of modules/chat/src/payload/migrations/20261129_165536_mod_chat_ai_models_5_5.ts
// so the local `payload migrate` CLI applies it — do not edit.
import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  // The column defaults move to the new values in the next migration
  // (20261129_165537_mod_chat_ai_models_5_5_defaults): Postgres refuses to use an enum value
  // added by ADD VALUE until the transaction that added it commits, and
  // Payload commits per migration.
  await db.execute(sql`
   ALTER TYPE "cms"."enum_kit_modules_mod_chat_llm_fallback_model" ADD VALUE 'anthropic/claude-sonnet-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum_kit_modules_mod_chat_llm_fallback_model" ADD VALUE 'anthropic/claude-opus-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum_kit_modules_mod_chat_llm_fallback_model" ADD VALUE 'anthropic/claude-haiku-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum_mod_chat_settings_llm_fallback_model" ADD VALUE 'anthropic/claude-sonnet-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum_mod_chat_settings_llm_fallback_model" ADD VALUE 'anthropic/claude-opus-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum_mod_chat_settings_llm_fallback_model" ADD VALUE 'anthropic/claude-haiku-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum__mod_chat_settings_v_version_llm_fallback_model" ADD VALUE 'anthropic/claude-sonnet-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum__mod_chat_settings_v_version_llm_fallback_model" ADD VALUE 'anthropic/claude-opus-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum__mod_chat_settings_v_version_llm_fallback_model" ADD VALUE 'anthropic/claude-haiku-5.5' BEFORE 'anthropic/claude-sonnet-4.5';`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."kit_modules" ALTER COLUMN "mod_chat_llm_fallback_model" SET DATA TYPE text;
  ALTER TABLE "cms"."kit_modules" ALTER COLUMN "mod_chat_llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-4.5'::text;
  DROP TYPE "cms"."enum_kit_modules_mod_chat_llm_fallback_model";
  CREATE TYPE "cms"."enum_kit_modules_mod_chat_llm_fallback_model" AS ENUM('anthropic/claude-sonnet-4.5', 'anthropic/claude-opus-4.1', 'anthropic/claude-haiku-4.5');
  ALTER TABLE "cms"."kit_modules" ALTER COLUMN "mod_chat_llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-4.5'::"cms"."enum_kit_modules_mod_chat_llm_fallback_model";
  ALTER TABLE "cms"."kit_modules" ALTER COLUMN "mod_chat_llm_fallback_model" SET DATA TYPE "cms"."enum_kit_modules_mod_chat_llm_fallback_model" USING "mod_chat_llm_fallback_model"::"cms"."enum_kit_modules_mod_chat_llm_fallback_model";
  ALTER TABLE "cms"."mod_chat_settings" ALTER COLUMN "llm_fallback_model" SET DATA TYPE text;
  ALTER TABLE "cms"."mod_chat_settings" ALTER COLUMN "llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-4.5'::text;
  DROP TYPE "cms"."enum_mod_chat_settings_llm_fallback_model";
  CREATE TYPE "cms"."enum_mod_chat_settings_llm_fallback_model" AS ENUM('anthropic/claude-sonnet-4.5', 'anthropic/claude-opus-4.1', 'anthropic/claude-haiku-4.5');
  ALTER TABLE "cms"."mod_chat_settings" ALTER COLUMN "llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-4.5'::"cms"."enum_mod_chat_settings_llm_fallback_model";
  ALTER TABLE "cms"."mod_chat_settings" ALTER COLUMN "llm_fallback_model" SET DATA TYPE "cms"."enum_mod_chat_settings_llm_fallback_model" USING "llm_fallback_model"::"cms"."enum_mod_chat_settings_llm_fallback_model";
  ALTER TABLE "cms"."_mod_chat_settings_v" ALTER COLUMN "version_llm_fallback_model" SET DATA TYPE text;
  ALTER TABLE "cms"."_mod_chat_settings_v" ALTER COLUMN "version_llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-4.5'::text;
  DROP TYPE "cms"."enum__mod_chat_settings_v_version_llm_fallback_model";
  CREATE TYPE "cms"."enum__mod_chat_settings_v_version_llm_fallback_model" AS ENUM('anthropic/claude-sonnet-4.5', 'anthropic/claude-opus-4.1', 'anthropic/claude-haiku-4.5');
  ALTER TABLE "cms"."_mod_chat_settings_v" ALTER COLUMN "version_llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-4.5'::"cms"."enum__mod_chat_settings_v_version_llm_fallback_model";
  ALTER TABLE "cms"."_mod_chat_settings_v" ALTER COLUMN "version_llm_fallback_model" SET DATA TYPE "cms"."enum__mod_chat_settings_v_version_llm_fallback_model" USING "version_llm_fallback_model"::"cms"."enum__mod_chat_settings_v_version_llm_fallback_model";`);
}
