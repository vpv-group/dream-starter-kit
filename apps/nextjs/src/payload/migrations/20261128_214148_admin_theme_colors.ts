import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_theme_settings_admin_colors" AS ENUM('site', 'payload');
  CREATE TYPE "cms"."enum__theme_settings_v_version_admin_colors" AS ENUM('site', 'payload');
  ALTER TABLE "cms"."theme_settings" ADD COLUMN "admin_colors" "cms"."enum_theme_settings_admin_colors" DEFAULT 'site';
  ALTER TABLE "cms"."_theme_settings_v" ADD COLUMN "version_admin_colors" "cms"."enum__theme_settings_v_version_admin_colors" DEFAULT 'site';`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."theme_settings" DROP COLUMN "admin_colors";
  ALTER TABLE "cms"."_theme_settings_v" DROP COLUMN "version_admin_colors";
  DROP TYPE "cms"."enum_theme_settings_admin_colors";
  DROP TYPE "cms"."enum__theme_settings_v_version_admin_colors";`);
}
