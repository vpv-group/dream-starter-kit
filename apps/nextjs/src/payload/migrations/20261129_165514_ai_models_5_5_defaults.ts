import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

// Moves the model columns' defaults to the Claude 5.5 slugs. Split from
// 20261129_165513_ai_models_5_5, which adds the enum values:
// Postgres only allows a new enum value to be used once the transaction that
// added it has committed.
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."image_generation_settings" ALTER COLUMN "audit_model" SET DEFAULT 'anthropic/claude-sonnet-5.5';
  ALTER TABLE "cms"."_image_generation_settings_v" ALTER COLUMN "version_audit_model" SET DEFAULT 'anthropic/claude-sonnet-5.5';`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."image_generation_settings" ALTER COLUMN "audit_model" SET DEFAULT 'anthropic/claude-sonnet-4.5';
  ALTER TABLE "cms"."_image_generation_settings_v" ALTER COLUMN "version_audit_model" SET DEFAULT 'anthropic/claude-sonnet-4.5';`);
}
