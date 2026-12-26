import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_authentication_settings_phone_signup" AS ENUM('off', 'optional', 'required');
  CREATE TYPE "cms"."enum__authentication_settings_v_version_phone_signup" AS ENUM('off', 'optional', 'required');
  ALTER TABLE "cms"."users" ADD COLUMN "phone_verified_at" timestamp(3) with time zone;
  ALTER TABLE "cms"."authentication_settings" ADD COLUMN "phone_signup" "cms"."enum_authentication_settings_phone_signup" DEFAULT 'off';
  ALTER TABLE "cms"."_authentication_settings_v" ADD COLUMN "version_phone_signup" "cms"."enum__authentication_settings_v_version_phone_signup" DEFAULT 'off';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."users" DROP COLUMN "phone_verified_at";
  ALTER TABLE "cms"."authentication_settings" DROP COLUMN "phone_signup";
  ALTER TABLE "cms"."_authentication_settings_v" DROP COLUMN "version_phone_signup";
  DROP TYPE "cms"."enum_authentication_settings_phone_signup";
  DROP TYPE "cms"."enum__authentication_settings_v_version_phone_signup";`)
}
