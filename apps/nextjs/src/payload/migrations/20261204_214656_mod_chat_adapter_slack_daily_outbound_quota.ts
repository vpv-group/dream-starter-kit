// GENERATED copy (`pnpm mod sync`) of modules/chat-adapter-slack/src/payload/migrations/20261204_214656_mod_chat_adapter_slack_daily_outbound_quota.ts
// so the local `payload migrate` CLI applies it — do not edit.
import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_adapter_chat_adapter_slack_daily_outbound_quota" numeric DEFAULT 200;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "adapter_chat_adapter_slack_daily_outbound_quota" numeric DEFAULT 200;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_adapter_chat_adapter_slack_daily_outbound_quota" numeric DEFAULT 200;`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_adapter_chat_adapter_slack_daily_outbound_quota";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "adapter_chat_adapter_slack_daily_outbound_quota";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_adapter_chat_adapter_slack_daily_outbound_quota";`);
}
