import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_authentication_settings_workspace_on_signup" AS ENUM('ask', 'auto');
  CREATE TYPE "cms"."enum__authentication_settings_v_version_workspace_on_signup" AS ENUM('ask', 'auto');
  ALTER TABLE "cms"."authentication_settings" ADD COLUMN "workspace_on_signup" "cms"."enum_authentication_settings_workspace_on_signup" DEFAULT 'ask';
  ALTER TABLE "cms"."authentication_settings" ADD COLUMN "auto_accept_invites" boolean DEFAULT false;
  ALTER TABLE "cms"."_authentication_settings_v" ADD COLUMN "version_workspace_on_signup" "cms"."enum__authentication_settings_v_version_workspace_on_signup" DEFAULT 'ask';
  ALTER TABLE "cms"."_authentication_settings_v" ADD COLUMN "version_auto_accept_invites" boolean DEFAULT false;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."authentication_settings" DROP COLUMN "workspace_on_signup";
  ALTER TABLE "cms"."authentication_settings" DROP COLUMN "auto_accept_invites";
  ALTER TABLE "cms"."_authentication_settings_v" DROP COLUMN "version_workspace_on_signup";
  ALTER TABLE "cms"."_authentication_settings_v" DROP COLUMN "version_auto_accept_invites";
  DROP TYPE "cms"."enum_authentication_settings_workspace_on_signup";
  DROP TYPE "cms"."enum__authentication_settings_v_version_workspace_on_signup";`)
}
