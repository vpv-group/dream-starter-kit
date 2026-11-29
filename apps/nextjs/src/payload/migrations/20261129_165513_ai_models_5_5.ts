import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  // The column defaults move to the new values in the next migration
  // (20261129_165514_ai_models_5_5_defaults): Postgres refuses to use an enum value
  // added by ADD VALUE until the transaction that added it commits, and
  // Payload commits per migration.
  await db.execute(sql`
   ALTER TYPE "cms"."enum_image_generation_settings_audit_model" ADD VALUE 'anthropic/claude-sonnet-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum_image_generation_settings_audit_model" ADD VALUE 'anthropic/claude-opus-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum_image_generation_settings_audit_model" ADD VALUE 'anthropic/claude-haiku-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum__image_generation_settings_v_version_audit_model" ADD VALUE 'anthropic/claude-sonnet-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum__image_generation_settings_v_version_audit_model" ADD VALUE 'anthropic/claude-opus-5.5' BEFORE 'anthropic/claude-sonnet-4.5';
  ALTER TYPE "cms"."enum__image_generation_settings_v_version_audit_model" ADD VALUE 'anthropic/claude-haiku-5.5' BEFORE 'anthropic/claude-sonnet-4.5';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."image_generation_settings" ALTER COLUMN "audit_model" SET DATA TYPE text;
  ALTER TABLE "cms"."image_generation_settings" ALTER COLUMN "audit_model" SET DEFAULT 'anthropic/claude-sonnet-4.5'::text;
  DROP TYPE "cms"."enum_image_generation_settings_audit_model";
  CREATE TYPE "cms"."enum_image_generation_settings_audit_model" AS ENUM('anthropic/claude-sonnet-4.5', 'anthropic/claude-opus-4.1', 'anthropic/claude-haiku-4.5');
  ALTER TABLE "cms"."image_generation_settings" ALTER COLUMN "audit_model" SET DEFAULT 'anthropic/claude-sonnet-4.5'::"cms"."enum_image_generation_settings_audit_model";
  ALTER TABLE "cms"."image_generation_settings" ALTER COLUMN "audit_model" SET DATA TYPE "cms"."enum_image_generation_settings_audit_model" USING "audit_model"::"cms"."enum_image_generation_settings_audit_model";
  ALTER TABLE "cms"."_image_generation_settings_v" ALTER COLUMN "version_audit_model" SET DATA TYPE text;
  ALTER TABLE "cms"."_image_generation_settings_v" ALTER COLUMN "version_audit_model" SET DEFAULT 'anthropic/claude-sonnet-4.5'::text;
  DROP TYPE "cms"."enum__image_generation_settings_v_version_audit_model";
  CREATE TYPE "cms"."enum__image_generation_settings_v_version_audit_model" AS ENUM('anthropic/claude-sonnet-4.5', 'anthropic/claude-opus-4.1', 'anthropic/claude-haiku-4.5');
  ALTER TABLE "cms"."_image_generation_settings_v" ALTER COLUMN "version_audit_model" SET DEFAULT 'anthropic/claude-sonnet-4.5'::"cms"."enum__image_generation_settings_v_version_audit_model";
  ALTER TABLE "cms"."_image_generation_settings_v" ALTER COLUMN "version_audit_model" SET DATA TYPE "cms"."enum__image_generation_settings_v_version_audit_model" USING "version_audit_model"::"cms"."enum__image_generation_settings_v_version_audit_model";`)
}
