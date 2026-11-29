// GENERATED copy (`pnpm mod sync`) of modules/chat/src/payload/migrations/20261129_165537_mod_chat_ai_models_5_5_defaults.ts
// so the local `payload migrate` CLI applies it — do not edit.
import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

// Moves the model columns' defaults to the Claude 5.5 slugs. Split from
// 20261129_165536_mod_chat_ai_models_5_5, which adds the enum values:
// Postgres only allows a new enum value to be used once the transaction that
// added it has committed.
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."kit_modules" ALTER COLUMN "mod_chat_llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-5.5';
  ALTER TABLE "cms"."mod_chat_settings" ALTER COLUMN "llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-5.5';
  ALTER TABLE "cms"."_mod_chat_settings_v" ALTER COLUMN "version_llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-5.5';`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."kit_modules" ALTER COLUMN "mod_chat_llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-4.5';
  ALTER TABLE "cms"."mod_chat_settings" ALTER COLUMN "llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-4.5';
  ALTER TABLE "cms"."_mod_chat_settings_v" ALTER COLUMN "version_llm_fallback_model" SET DEFAULT 'anthropic/claude-haiku-4.5';`);
}
