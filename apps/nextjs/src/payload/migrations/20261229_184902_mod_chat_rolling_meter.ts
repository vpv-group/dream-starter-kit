// GENERATED copy (`pnpm mod sync`) of modules/chat/src/payload/migrations/20261229_184902_mod_chat_rolling_meter.ts
// so the local `payload migrate` CLI applies it — do not edit.
import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

// AI Chat → Paywall → Metered Paywall: the "Rolling Hours" period, its
// window length and the optional 7-day cap. Additive: a new enum value and
// two columns with defaults, so the previous release keeps working.

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "cms"."enum_kit_modules_mod_chat_paywall_metered_period" ADD VALUE IF NOT EXISTS 'rolling';
  ALTER TYPE "cms"."enum_mod_chat_settings_paywall_metered_period" ADD VALUE IF NOT EXISTS 'rolling';
  ALTER TYPE "cms"."enum__mod_chat_settings_v_version_paywall_metered_period" ADD VALUE IF NOT EXISTS 'rolling';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN IF NOT EXISTS "mod_chat_paywall_metered_window_hours" numeric DEFAULT 5;
  ALTER TABLE "cms"."kit_modules" ADD COLUMN IF NOT EXISTS "mod_chat_paywall_metered_weekly_limit" numeric DEFAULT 0;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN IF NOT EXISTS "paywall_metered_window_hours" numeric DEFAULT 5;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN IF NOT EXISTS "paywall_metered_weekly_limit" numeric DEFAULT 0;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN IF NOT EXISTS "version_paywall_metered_window_hours" numeric DEFAULT 5;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN IF NOT EXISTS "version_paywall_metered_weekly_limit" numeric DEFAULT 0;`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."kit_modules" ALTER COLUMN "mod_chat_paywall_metered_period" SET DATA TYPE text;
  ALTER TABLE "cms"."kit_modules" ALTER COLUMN "mod_chat_paywall_metered_period" SET DEFAULT 'month'::text;
  DROP TYPE "cms"."enum_kit_modules_mod_chat_paywall_metered_period";
  CREATE TYPE "cms"."enum_kit_modules_mod_chat_paywall_metered_period" AS ENUM('day', 'week', 'month', 'year', 'lifetime');
  ALTER TABLE "cms"."kit_modules" ALTER COLUMN "mod_chat_paywall_metered_period" SET DEFAULT 'month'::"cms"."enum_kit_modules_mod_chat_paywall_metered_period";
  ALTER TABLE "cms"."kit_modules" ALTER COLUMN "mod_chat_paywall_metered_period" SET DATA TYPE "cms"."enum_kit_modules_mod_chat_paywall_metered_period" USING "mod_chat_paywall_metered_period"::"cms"."enum_kit_modules_mod_chat_paywall_metered_period";
  ALTER TABLE "cms"."mod_chat_settings" ALTER COLUMN "paywall_metered_period" SET DATA TYPE text;
  ALTER TABLE "cms"."mod_chat_settings" ALTER COLUMN "paywall_metered_period" SET DEFAULT 'month'::text;
  DROP TYPE "cms"."enum_mod_chat_settings_paywall_metered_period";
  CREATE TYPE "cms"."enum_mod_chat_settings_paywall_metered_period" AS ENUM('day', 'week', 'month', 'year', 'lifetime');
  ALTER TABLE "cms"."mod_chat_settings" ALTER COLUMN "paywall_metered_period" SET DEFAULT 'month'::"cms"."enum_mod_chat_settings_paywall_metered_period";
  ALTER TABLE "cms"."mod_chat_settings" ALTER COLUMN "paywall_metered_period" SET DATA TYPE "cms"."enum_mod_chat_settings_paywall_metered_period" USING "paywall_metered_period"::"cms"."enum_mod_chat_settings_paywall_metered_period";
  ALTER TABLE "cms"."_mod_chat_settings_v" ALTER COLUMN "version_paywall_metered_period" SET DATA TYPE text;
  ALTER TABLE "cms"."_mod_chat_settings_v" ALTER COLUMN "version_paywall_metered_period" SET DEFAULT 'month'::text;
  DROP TYPE "cms"."enum__mod_chat_settings_v_version_paywall_metered_period";
  CREATE TYPE "cms"."enum__mod_chat_settings_v_version_paywall_metered_period" AS ENUM('day', 'week', 'month', 'year', 'lifetime');
  ALTER TABLE "cms"."_mod_chat_settings_v" ALTER COLUMN "version_paywall_metered_period" SET DEFAULT 'month'::"cms"."enum__mod_chat_settings_v_version_paywall_metered_period";
  ALTER TABLE "cms"."_mod_chat_settings_v" ALTER COLUMN "version_paywall_metered_period" SET DATA TYPE "cms"."enum__mod_chat_settings_v_version_paywall_metered_period" USING "version_paywall_metered_period"::"cms"."enum__mod_chat_settings_v_version_paywall_metered_period";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN IF EXISTS "mod_chat_paywall_metered_window_hours";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN IF EXISTS "mod_chat_paywall_metered_weekly_limit";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN IF EXISTS "paywall_metered_window_hours";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN IF EXISTS "paywall_metered_weekly_limit";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN IF EXISTS "version_paywall_metered_window_hours";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN IF EXISTS "version_paywall_metered_weekly_limit";`);
}
