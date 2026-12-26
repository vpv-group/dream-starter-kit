import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "cms"."enum_authentication_settings_login_methods_method" ADD VALUE 'facebook' BEFORE 'sso';
  ALTER TYPE "cms"."enum__authentication_settings_v_version_login_methods_method" ADD VALUE 'facebook' BEFORE 'sso';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."authentication_settings_login_methods" ALTER COLUMN "method" SET DATA TYPE text;
  DROP TYPE "cms"."enum_authentication_settings_login_methods_method";
  CREATE TYPE "cms"."enum_authentication_settings_login_methods_method" AS ENUM('password', 'magicLink', 'emailOtp', 'google', 'apple', 'sso');
  ALTER TABLE "cms"."authentication_settings_login_methods" ALTER COLUMN "method" SET DATA TYPE "cms"."enum_authentication_settings_login_methods_method" USING "method"::"cms"."enum_authentication_settings_login_methods_method";
  ALTER TABLE "cms"."_authentication_settings_v_version_login_methods" ALTER COLUMN "method" SET DATA TYPE text;
  DROP TYPE "cms"."enum__authentication_settings_v_version_login_methods_method";
  CREATE TYPE "cms"."enum__authentication_settings_v_version_login_methods_method" AS ENUM('password', 'magicLink', 'emailOtp', 'google', 'apple', 'sso');
  ALTER TABLE "cms"."_authentication_settings_v_version_login_methods" ALTER COLUMN "method" SET DATA TYPE "cms"."enum__authentication_settings_v_version_login_methods_method" USING "method"::"cms"."enum__authentication_settings_v_version_login_methods_method";`)
}
