import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."authentication_settings" ADD COLUMN "name_heading" varchar;
  ALTER TABLE "cms"."authentication_settings" ADD COLUMN "name_description" varchar;
  ALTER TABLE "cms"."authentication_settings" ADD COLUMN "sign_up_complete_text" varchar;
  ALTER TABLE "cms"."_authentication_settings_v" ADD COLUMN "version_name_heading" varchar;
  ALTER TABLE "cms"."_authentication_settings_v" ADD COLUMN "version_name_description" varchar;
  ALTER TABLE "cms"."_authentication_settings_v" ADD COLUMN "version_sign_up_complete_text" varchar;`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."authentication_settings" DROP COLUMN "name_heading";
  ALTER TABLE "cms"."authentication_settings" DROP COLUMN "name_description";
  ALTER TABLE "cms"."authentication_settings" DROP COLUMN "sign_up_complete_text";
  ALTER TABLE "cms"."_authentication_settings_v" DROP COLUMN "version_name_heading";
  ALTER TABLE "cms"."_authentication_settings_v" DROP COLUMN "version_name_description";
  ALTER TABLE "cms"."_authentication_settings_v" DROP COLUMN "version_sign_up_complete_text";`);
}
